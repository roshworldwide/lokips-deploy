package com.lokips.android.ui.feature.messages

import com.lokips.android.core.network.ApiError
import com.lokips.android.core.network.OFFLINE_MESSAGE
import com.lokips.android.data.model.Message
import com.lokips.android.data.model.SendMessagePayload
import com.lokips.android.data.model.ShareRecipient
import com.lokips.android.data.model.ShareRecipientPage
import com.lokips.android.data.repository.MessageRepository
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.net.SocketTimeoutException
import java.net.UnknownHostException

/**
 * The Send screen's ViewModel (share spec v2, Blank 67): the "Search people"
 * race, per-recipient results with the S17 wording, and Copy link feedback.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class SendPostViewModelTest {

    private val dispatcher = StandardTestDispatcher()
    private val repo = mockk<MessageRepository>()

    @Before fun setUp() = Dispatchers.setMain(dispatcher)

    @After fun tearDown() = Dispatchers.resetMain()

    private fun person(id: String) = ShareRecipient(id = id, name = "Name $id", username = id)

    private fun message(id: String) = Message(id = id, conversationId = "c", senderId = "me", body = "", createdAt = 0)

    private fun TestScope.started(): SendPostViewModel {
        coEvery { repo.shareRecipients(q = "", cursor = null) } returns ShareRecipientPage(listOf(person("a"), person("b")), null)
        return SendPostViewModel(repo).also {
            it.start()
            advanceUntilIdle()
        }
    }

    @Test
    fun `a slow answer for an older query never replaces the newer list`() = runTest(dispatcher) {
        val vm = started()
        coEvery { repo.shareRecipients(q = "al", cursor = null) } coAnswers {
            delay(2_000)
            ShareRecipientPage(listOf(person("old")), null)
        }
        coEvery { repo.shareRecipients(q = "ali", cursor = null) } returns ShareRecipientPage(listOf(person("alice")), null)

        vm.onQueryChange("al")
        advanceTimeBy(400) // past the debounce: the "al" request is in flight
        vm.onQueryChange("ali")
        advanceUntilIdle()

        assertEquals(listOf("alice"), vm.ui.value.recipients.map { it.id })
        assertFalse(vm.ui.value.loading)
    }

    @Test
    fun `a next page fetched for the old query is not appended to a new search`() = runTest(dispatcher) {
        coEvery { repo.shareRecipients(q = "", cursor = null) } returns
            ShareRecipientPage((1..20).map { person("p$it") }, "cursor-1")
        coEvery { repo.shareRecipients(q = "", cursor = "cursor-1") } coAnswers {
            delay(1_000)
            ShareRecipientPage(listOf(person("stale")), null)
        }
        coEvery { repo.shareRecipients(q = "z", cursor = null) } returns ShareRecipientPage(listOf(person("zed")), null)
        val vm = SendPostViewModel(repo)
        vm.start()
        advanceUntilIdle()

        vm.onRowVisible(19) // near the end → next page starts
        runCurrent()
        vm.onQueryChange("z")
        advanceUntilIdle()

        assertEquals(listOf("zed"), vm.ui.value.recipients.map { it.id })
    }

    @Test
    fun `everyone delivered closes the screen`() = runTest(dispatcher) {
        val vm = started()
        coEvery { repo.findOrCreate(any()) } returns "c1"
        coEvery { repo.send("c1", any()) } returns message("m")
        vm.toggle(person("a"))
        vm.toggle(person("b"))
        vm.onNoteChange("  look at this  ")

        vm.send("post-1")
        advanceUntilIdle()

        assertTrue(vm.ui.value.sendComplete)
        assertNull(vm.ui.value.error)
        coVerify(exactly = 2) { repo.send("c1", SendMessagePayload(body = "look at this", sharedPostId = "post-1")) }
    }

    @Test
    fun `one refused recipient gets exactly the S17 sentence`() = runTest(dispatcher) {
        val vm = started()
        coEvery { repo.findOrCreate("a") } returns "c-a"
        coEvery { repo.send("c-a", any()) } throws ApiError.Forbidden("This account is not accepting messages.")
        vm.toggle(person("a"))

        vm.send("post-1")
        advanceUntilIdle()

        val ui = vm.ui.value
        assertFalse(ui.sendComplete)
        assertEquals("This account is not accepting messages.", ui.error)
        assertEquals(listOf("a"), ui.selected.map { it.id })
    }

    @Test
    fun `a partial failure keeps the failed people selected and named, drops the delivered`() = runTest(dispatcher) {
        coEvery { repo.shareRecipients(q = "", cursor = null) } returns
            ShareRecipientPage(listOf(person("ok"), person("closed"), person("gone"), person("away")), null)
        val vm = SendPostViewModel(repo)
        vm.start()
        advanceUntilIdle()
        coEvery { repo.findOrCreate("ok") } returns "c-ok"
        coEvery { repo.send("c-ok", any()) } returns message("m1")
        // A new thread the server refuses with its own code — still the one sentence.
        coEvery { repo.findOrCreate("closed") } throws ApiError.Forbidden("Follow @closed to send a message")
        coEvery { repo.findOrCreate("gone") } returns "c-gone"
        coEvery { repo.send("c-gone", any()) } throws ApiError.NotFound("This post is no longer available.")
        coEvery { repo.findOrCreate("away") } throws ApiError.Network(UnknownHostException("no dns"))
        listOf("ok", "closed", "gone", "away").forEach { vm.toggle(person(it)) }
        vm.onNoteChange("hey")

        vm.send("post-1")
        advanceUntilIdle()

        val ui = vm.ui.value
        assertFalse(ui.sendComplete)
        assertEquals(listOf("closed", "gone", "away"), ui.selected.map { it.id })
        assertEquals(
            listOf(
                "@closed: This account is not accepting messages.",
                "@gone: This post is no longer available.",
                "@away: $OFFLINE_MESSAGE",
            ).joinToString("\n"),
            ui.error,
        )
        assertEquals(listOf("ok"), ui.deliveredTo)
        assertEquals("hey", ui.note) // kept for the retry
    }

    @Test
    fun `failure text maps every kind the way P-b says`() {
        assertEquals(NOT_ACCEPTING_MESSAGES, shareFailureText(ApiError.Forbidden("You can no longer message this account")))
        assertEquals(OFFLINE_MESSAGE, shareFailureText(ApiError.Network(UnknownHostException())))
        assertEquals("The connection timed out. Please try again.", shareFailureText(ApiError.Network(SocketTimeoutException())))
        assertEquals("This post is no longer available.", shareFailureText(ApiError.NotFound("This post is no longer available.")))
        assertEquals("Something went wrong", shareFailureText(ApiError.Server(500, "Something went wrong", "req")))
        assertEquals("Couldn't send. Please try again.", shareFailureText(IllegalStateException("boom")))
    }

    @Test
    fun `copy link shows a check for about a second and a half`() = runTest(dispatcher) {
        val vm = started()
        vm.onLinkCopied()
        assertTrue(vm.ui.value.copied)
        advanceTimeBy(1_400)
        assertTrue(vm.ui.value.copied)
        advanceTimeBy(200)
        assertFalse(vm.ui.value.copied)
    }

    @Test
    fun `the selection is capped at five and survives a search that hides it`() = runTest(dispatcher) {
        val vm = started()
        (1..6).forEach { vm.toggle(person("s$it")) }
        assertEquals(5, vm.ui.value.selected.size)
        coEvery { repo.shareRecipients(q = "zz", cursor = null) } returns ShareRecipientPage(emptyList(), null)
        vm.onQueryChange("zz")
        advanceUntilIdle()
        assertEquals(5, vm.ui.value.selected.size)
        assertTrue(vm.ui.value.recipients.isEmpty())
    }
}
