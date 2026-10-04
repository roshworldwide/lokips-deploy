package com.lokips.android.ui.feature.opinions

import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.LTopicDetailEnvelope
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.repository.OpinionRepository
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.mockk
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * The "downvote lands on the wrong opinion" bug (Opinions spec, 2026-10-01):
 * a vote changes only the tapped opinion's id, and the thread re-ranks on the
 * server's answer — not on the optimistic tap, which slid the row out from
 * under the finger so the next tap hit a different opinion.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class LTopicDetailViewModelTest {

    @Before fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @After fun tearDown() {
        Dispatchers.resetMain()
    }

    private fun opinion(id: String, up: Int, at: Long) =
        Opinion(id = id, topicId = "t", authorOpinionId = "opinionAAAAAA", text = id, avatarSeed = "s", upvotes = up, createdAt = at)

    @Test
    fun `a vote changes only the tapped opinion and re-ranks on the server's answer`() {
        val repo = mockk<OpinionRepository>(relaxed = true)
        val a = opinion("a", up = 2, at = 4)
        val b = opinion("b", up = 1, at = 3)
        val c = opinion("c", up = 1, at = 2)
        val d = opinion("d", up = 0, at = 1)
        val topic = LTopic(id = "t", slug = "x", name = "L.x", description = "d", createdAt = 0)
        coEvery { repo.topic("x", null, null) } returns LTopicDetailEnvelope(topic, listOf(d, c, b, a))
        val answer = CompletableDeferred<Opinion>()
        coEvery { repo.vote("b", "down") } coAnswers { answer.await() }

        val vm = LTopicDetailViewModel(repo)
        vm.load("x", focus = null, compose = false)
        val ids = { vm.ui.value.opinions.map { it.id } }
        assertEquals(listOf("a", "b", "c", "d"), ids())

        vm.vote("b", "down") {}
        // Optimistic: only b's counts move, and b keeps its slot until the server answers.
        assertEquals(listOf("a", "b", "c", "d"), ids())
        val byId = vm.ui.value.opinions.associateBy { it.id }
        assertEquals(Triple(1, 1, "down"), byId.getValue("b").let { Triple(it.upvotes, it.downvotes, it.myVote) })
        for (other in listOf(a, c, d)) assertEquals(other, byId.getValue(other.id))
        coVerify(exactly = 1) { repo.vote("b", "down") }

        answer.complete(b.copy(downvotes = 1, myVote = "down"))
        // b is now score 0: below c (score 1), above d (score 0 but fewer upvotes).
        assertEquals(listOf("a", "c", "b", "d"), ids())
    }

    /** Item 5: the creator's "Delete topic" leaves the thread only once the server agrees. */
    @Test
    fun `deleting the topic leaves the thread only after the server deletes it`() {
        val repo = mockk<OpinionRepository>(relaxed = true)
        val topic = LTopic(id = "t-del", slug = "gone", name = "L.gone", description = "d", createdAt = 0, isMine = true)
        coEvery { repo.topic("gone", null, null) } returns LTopicDetailEnvelope(topic, emptyList())
        coEvery { repo.deleteTopic("t-del") } throws IllegalStateException("403") andThen Unit

        val vm = LTopicDetailViewModel(repo)
        vm.load("gone", focus = null, compose = false)
        var left = 0
        val messages = mutableListOf<String>()

        vm.deleteTopic(onResult = { messages += it }, onDeleted = { left++ })
        assertEquals(0, left)
        assertEquals(listOf("Couldn't delete the topic."), messages)
        assertFalse("t-del" in deletedTopicIds)

        vm.deleteTopic(onResult = { messages += it }, onDeleted = { left++ })
        assertEquals(1, left)
        assertEquals("Topic deleted", messages.last())
        // So the profile's once-loaded L.Topics tab drops its card too.
        assertTrue("t-del" in deletedTopicIds)
    }
}
