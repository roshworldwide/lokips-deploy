package com.lokips.android.ui.feature.saved

import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.model.OpinionTopicRef
import com.lokips.android.data.model.SavedOpinionsEnvelope
import com.lokips.android.data.repository.OpinionRepository
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Saved → Opinions (Blank 65 C4): `GET /opinions/saved` mapped into the tab, and its cards' actions. */
@OptIn(ExperimentalCoroutinesApi::class)
class SavedViewModelTest {

    private val opinions = mockk<OpinionRepository>(relaxed = true)

    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())

    @After fun tearDown() = Dispatchers.resetMain()

    private fun vm() = SavedViewModel(mockk(relaxed = true), mockk(relaxed = true), mockk(relaxed = true), opinions)

    private val ref = OpinionTopicRef(id = "t1", slug = "diwali2026", name = "L.diwali2026", description = "Diwali plans")
    private val topic = LTopic(
        id = "t1", slug = "diwali2026", name = "L.diwali2026", description = "Diwali plans",
        createdAt = 1L, opinionCount = 89, views = 6_400, creatorHandle = "diya", isSaved = true,
    )

    private fun opinion(id: String, topic: OpinionTopicRef? = ref, up: Int = 3, down: Int = 1, myVote: String? = null) = Opinion(
        id = id, topicId = "t1", authorOpinionId = "opnion7X9K2M", text = "text $id", avatarSeed = id,
        upvotes = up, downvotes = down, views = 40, createdAt = 2L, myVote = myVote, isSaved = true, topic = topic,
    )

    private fun openOpinionsTab(vm: SavedViewModel) {
        vm.selectTab(SavedTab.OPINIONS)
        vm.loadCurrent()
    }

    @Test
    fun `saved topics and opinions land in the Opinions tab, each opinion with its topic`() {
        coEvery { opinions.saved() } returns SavedOpinionsEnvelope(
            topics = listOf(topic),
            opinions = listOf(opinion("o1"), opinion("orphan", topic = null), opinion("o2")),
        )
        val vm = vm()
        openOpinionsTab(vm)

        val ui = vm.ui.value
        assertEquals(listOf("t1"), ui.savedTopics.map { it.id })
        assertEquals("diya", ui.savedTopics.single().creatorHandle)
        // An opinion is listed under its topic's name — one whose topic didn't come back is left out.
        assertEquals(listOf("o1", "o2"), ui.savedOpinions.map { it.id })
        assertEquals("L.diwali2026", ui.savedOpinions.first().topic?.name)
        assertFalse(ui.isLoading)
        assertNull(ui.error)
    }

    @Test
    fun `nothing saved is an empty tab, not an error`() {
        coEvery { opinions.saved() } returns SavedOpinionsEnvelope()
        val vm = vm()
        openOpinionsTab(vm)
        assertTrue(vm.ui.value.savedTopics.isEmpty() && vm.ui.value.savedOpinions.isEmpty())
        assertNull(vm.ui.value.error)
    }

    @Test
    fun `a load failure is reported`() {
        coEvery { opinions.saved() } throws ApiError.Server(500, "boom", null)
        val vm = vm()
        openOpinionsTab(vm)
        assertTrue(vm.ui.value.error != null)
    }

    @Test
    fun `voting on a saved opinion keeps its topic line`() {
        coEvery { opinions.saved() } returns SavedOpinionsEnvelope(opinions = listOf(opinion("o1")))
        // The vote response carries no `topic`.
        coEvery { opinions.vote("o1", "up") } returns opinion("o1", topic = null, up = 4, myVote = "up")
        val vm = vm()
        openOpinionsTab(vm)

        vm.voteOpinion("o1", "up") {}
        val o = vm.ui.value.savedOpinions.single()
        assertEquals("up", o.myVote)
        assertEquals(4, o.upvotes)
        assertEquals(ref, o.topic)
        coVerify(exactly = 1) { opinions.vote("o1", "up") }
    }

    @Test
    fun `unsaving flips the bookmark and a failure puts it back`() {
        coEvery { opinions.saved() } returns SavedOpinionsEnvelope(opinions = listOf(opinion("o1")))
        coEvery { opinions.save("o1", false) } throws ApiError.Server(500, "boom", null)
        val vm = vm()
        openOpinionsTab(vm)
        var error: String? = null

        vm.toggleSaveOpinion(vm.ui.value.savedOpinions.single()) { error = it }
        assertTrue(vm.ui.value.savedOpinions.single().isSaved)
        assertEquals("Couldn't save the opinion.", error)
    }
}
