package com.lokips.android.ui

import android.content.Intent
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.click
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import com.lokips.android.core.common.Haptics
import com.lokips.android.core.network.ApiError
import com.lokips.android.data.model.MediaDimensions
import com.lokips.android.data.model.Message
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.PostMediaType
import com.lokips.android.data.model.ReplyPermission
import com.lokips.android.data.model.ReplySettings
import com.lokips.android.data.model.ShareRecipient
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UsernameAvailabilityResponse
import com.lokips.android.screenshots.Blank67Fixtures
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.app.LocalFeedStore
import com.lokips.android.ui.app.LocalSendPost
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.ToastController
import com.lokips.android.ui.feature.companies.CreateCompanyScreen
import com.lokips.android.ui.feature.companies.CreateCompanyViewModel
import com.lokips.android.ui.feature.feed.PostActionsBar
import com.lokips.android.ui.feature.messages.ConversationContent
import com.lokips.android.ui.feature.messages.ConversationViewModel
import com.lokips.android.ui.feature.messages.SendPostContent
import com.lokips.android.ui.feature.messages.SendPostViewModel
import com.lokips.android.ui.feature.profile.ProfileHeader
import com.lokips.android.ui.theme.LokipsTheme
import androidx.compose.runtime.CompositionLocalProvider
import io.mockk.coEvery
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Blank 67 interactions a static render can't show, driven through the real
 * composables under Robolectric: the Send screen's search mode (S6/S7, P-i),
 * long-press and tap on chat photos and share cards (B1, B8, P-m), the
 * profile photo viewer (B9) and the company wizard's back on the code step
 * (A2). The search states are captured as screenshots too.
 */
@OptIn(ExperimentalRoborazziApi::class, ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w393dp-h851dp-xxhdpi")
class Blank67InteractionTest {

    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    // ── Send screen: search mode ─────────────────────────────────────────

    private var backs = 0
    private var sends = 0

    /** [SendPostContent] with the ViewModel's search/selection behaviour stood in. */
    @Composable
    private fun SendHarness(people: List<ShareRecipient> = Blank67Fixtures.people) {
        var ui by remember { mutableStateOf(SendPostViewModel.UiState(recipients = people, loadedOnce = true)) }
        LokipsTheme(darkTheme = false) {
            Blank67Fixtures.Media {
                Box(Modifier.fillMaxSize().background(LokipsTheme.colors.background)) {
                    SendPostContent(
                        ui = ui,
                        mediaUrl = Blank67Fixtures.CLIP_URL,
                        videoUrl = Blank67Fixtures.CLIP_URL,
                        isVideo = true,
                        authorHandle = "maya.codes",
                        authorAvatarUrl = null,
                        mediaWidth = 1080,
                        mediaHeight = 1920,
                        onBack = { backs++ },
                        onCopyLink = {},
                        onWhatsApp = {},
                        onQueryChange = { q ->
                            ui = ui.copy(
                                query = q,
                                recipients = people.filter { q.isBlank() || it.name.contains(q, true) || it.username.contains(q, true) },
                            )
                        },
                        onToggle = { r ->
                            ui = ui.copy(selected = if (ui.isSelected(r.id)) ui.selected.filterNot { it.id == r.id } else ui.selected + r)
                        },
                        onNoteChange = { ui = ui.copy(note = it) },
                        onSend = { sends++ },
                    )
                }
            }
        }
    }

    private fun focusSearch() {
        compose.onNodeWithTag("send-search").performClick()
        compose.waitForIdle()
    }

    @Test
    fun `focusing search removes the preview and the composer, and the list starts under the field`() {
        compose.setContent { SendHarness() }
        compose.onNodeWithTag("send-preview").assertIsDisplayed()
        compose.onNodeWithTag("send-note").assertIsDisplayed()

        focusSearch()
        compose.onNodeWithTag("send-preview").assertDoesNotExist()
        compose.onNodeWithTag("send-note").assertDoesNotExist()
        compose.onNodeWithTag("send-compact-bar").assertDoesNotExist()
        // Header actions stay in search mode (S8).
        compose.onNodeWithContentDescription("Copy link").assertIsDisplayed()
        compose.onNodeWithContentDescription("Share to WhatsApp").assertIsDisplayed()
        compose.onNodeWithText("Priya Menon").assertIsDisplayed()

        compose.onNodeWithTag("send-search").performTextInput("pri")
        compose.waitForIdle()
        compose.onNodeWithText("Alex Johnson").assertDoesNotExist()
        compose.onRoot().captureRoboImage("screenshots/blank67/send_searching_light.png")
    }

    @Test
    fun `picking someone while searching shows a compact send bar with no text field`() {
        compose.setContent { SendHarness() }
        focusSearch()
        compose.onNodeWithText("Christy Flatley").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("send-compact-bar").assertIsDisplayed()
        compose.onNodeWithText("To @christy").assertIsDisplayed()
        compose.onNodeWithTag("send-note").assertDoesNotExist()
        // Still searching: the preview stays out.
        compose.onNodeWithTag("send-preview").assertDoesNotExist()
        compose.onRoot().captureRoboImage("screenshots/blank67/send_searching_selected_light.png")

        compose.onNodeWithContentDescription("Send").performClick()
        assertEquals(1, sends)
    }

    @Test
    fun `the header arrow leaves search mode first, and only the next tap leaves the screen`() {
        compose.setContent { SendHarness() }
        focusSearch()
        compose.onNodeWithContentDescription("Back").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("send-preview").assertIsDisplayed()
        assertEquals(0, backs)
        compose.onNodeWithContentDescription("Back").performClick()
        assertEquals(1, backs)
    }

    @Test
    fun `system back while searching restores the preview`() {
        compose.setContent { SendHarness() }
        focusSearch()
        compose.activity.onBackPressedDispatcher.onBackPressed()
        compose.waitForIdle()
        compose.onNodeWithTag("send-preview").assertIsDisplayed()
        compose.onNodeWithTag("send-note").assertIsDisplayed()
        assertEquals(0, backs)
    }

    @Test
    fun `the keyboard's Search key leaves search mode`() {
        compose.setContent { SendHarness() }
        focusSearch()
        compose.onNodeWithTag("send-search").performImeAction()
        compose.waitForIdle()
        compose.onNodeWithTag("send-preview").assertIsDisplayed()
    }

    @Test
    fun `clearing after scrolling down brings the preview back into view`() {
        val many = (1..30).map { ShareRecipient("p$it", "Person $it", "person$it") }
        compose.setContent { SendHarness(many) }
        focusSearch()
        compose.onNodeWithTag("send-list").performScrollToIndex(25)
        compose.waitForIdle()
        compose.onNodeWithContentDescription("Clear search").performClick()
        compose.waitForIdle()
        // Re-inserted above an anchored list, it used to stay off-screen.
        compose.onNodeWithTag("send-preview").assertIsDisplayed()
    }

    // ── Chat: photos and share cards ─────────────────────────────────────

    private val maya = Message.SharedPost.Author(id = "u-maya", username = "maya.codes", name = "Maya")
    private val clip = Message.SharedPost(
        id = "p-clip", media = listOf(Blank67Fixtures.CLIP_URL), mediaType = "video", author = maya,
        mediaMeta = listOf(MediaDimensions(1080, 1920)),
    )

    private val thread = listOf(
        Message(id = "m1", conversationId = "c", senderId = "u-maya", body = "", createdAt = 1_750_000_000_000L, sharedPostId = "p-clip", sharedPost = clip),
        Message(id = "m2", conversationId = "c", senderId = "me", body = "", createdAt = 1_750_000_060_000L, mediaUrl = Blank67Fixtures.PHOTO_URL),
        Message(id = "m3", conversationId = "c", senderId = "u-maya", body = "", createdAt = 1_750_000_120_000L, sharedPostId = "p-gone"),
    )

    private var opened: Message.SharedPost? = null

    @Composable
    private fun ChatHarness() {
        var ui by remember { mutableStateOf(ConversationViewModel.UiState(messages = thread, otherName = "Maya", isLoading = false)) }
        LokipsTheme(darkTheme = false) {
            Blank67Fixtures.Media {
                ConversationContent(
                    ui = ui, viewerId = "me", onBack = {}, onOpenProfile = {}, onReply = {},
                    onLongPress = { ui = ui.copy(actionTarget = it) },
                    onDismissActions = { ui = ui.copy(actionTarget = null) },
                    onLoadOlder = {}, onCancelReply = {}, onDraftChange = {}, onPickImage = {}, onRemoveImage = {}, onSend = {},
                    onOpenSharedPost = { opened = it },
                )
            }
        }
    }

    @Test
    fun `a share card opens the post on tap and the action sheet on long-press`() {
        compose.setContent { ChatHarness() }
        compose.onNodeWithTag("share-card").performClick()
        compose.waitForIdle()
        assertEquals("p-clip", opened?.id)
        assertTrue(opened!!.isVideo)

        compose.onNodeWithTag("share-card").performTouchInput { longClick() }
        compose.waitForIdle()
        compose.onNodeWithText("Delete for me").assertIsDisplayed()
    }

    @Test
    fun `a chat photo opens full screen on tap and still has its long-press menu`() {
        compose.setContent { ChatHarness() }
        compose.onNodeWithTag("chat-photo").performTouchInput { longClick() }
        compose.waitForIdle()
        compose.onNodeWithText("Delete for everyone").assertIsDisplayed()
    }

    @Test
    fun `tapping a chat photo opens the viewer, which closes`() {
        compose.setContent { ChatHarness() }
        compose.onNodeWithTag("chat-photo").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("photo-viewer").assertIsDisplayed()
        captureScreenRoboImage("screenshots/blank67/chat_photo_viewer.png")
        compose.onNodeWithContentDescription("Close").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("photo-viewer").assertDoesNotExist()
    }

    @Test
    fun `an unavailable share says so and opens nothing`() {
        compose.setContent { ChatHarness() }
        compose.onNodeWithText("This post is no longer available").assertIsDisplayed()
        compose.onNodeWithTag("share-card-unavailable").performClick()
        compose.waitForIdle()
        assertEquals(null, opened)
    }

    // ── Profile photo (B9) ───────────────────────────────────────────────

    @Test
    fun `tapping a profile photo shows it large - the backdrop and the close button each close it`() {
        val user = User(id = "u", name = "Bea", username = "bea", avatar = Blank67Fixtures.PHOTO_URL, createdAt = 1L)
        compose.setContent {
            LokipsTheme(darkTheme = false) {
                Blank67Fixtures.Media {
                    ProfileHeader(
                        user = user, isFollowing = false, followersCount = 0, followPending = false, isSelf = false,
                        onOpenFollowers = {}, onOpenFollowing = {}, onOpenProfileViews = {}, onOpenEdit = {},
                        onFollow = {}, onMessage = {},
                    )
                }
            }
        }
        val photo = SemanticsMatcher("click label View profile photo") {
            it.config.getOrNull(SemanticsActions.OnClick)?.label == "View profile photo"
        }
        compose.onNode(photo).performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("avatar-viewer").assertIsDisplayed()
        captureScreenRoboImage("screenshots/blank67/profile_photo_viewer.png")
        // A tap outside the photo — the dim backdrop's bottom-left corner.
        compose.onNodeWithTag("avatar-viewer").performTouchInput { click(Offset(24f, height - 24f)) }
        compose.waitForIdle()
        compose.onNodeWithTag("avatar-viewer").assertDoesNotExist()

        compose.onNode(photo).performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("Close").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("avatar-viewer").assertDoesNotExist()
    }

    // ── Company sign-up: back on the code step (A2) ──────────────────────

    @Before fun setMain() = Dispatchers.setMain(UnconfinedTestDispatcher())

    @After fun resetMain() = Dispatchers.resetMain()

    @Test
    fun `system back on the company code step goes to step 4 with everything kept`() {
        val session = mockk<SessionManager>(relaxed = true) {
            every { isSignedIn } returns false
            every { user } returns null
            every { lastError } returns MutableStateFlow(null)
        }
        val vm = CreateCompanyViewModel(
            context = RuntimeEnvironment.getApplication(),
            companyRepository = mockk(relaxed = true),
            uploadRepository = mockk(relaxed = true),
            authRepository = mockk(relaxed = true) {
                coEvery { usernameAvailable(any()) } returns UsernameAvailabilityResponse(true, null)
            },
            sessionManager = session,
            draftStore = mockk(relaxed = true),
        )
        vm.setName("Acme Labs"); vm.setUsername("acmelabs"); vm.setIndustry("Technology"); vm.setSize("1-10 employees")
        vm.advance()
        vm.setEmail("hello@acme.io"); vm.setCity("Pune")
        vm.advance()
        vm.setDescription("We build things.")
        vm.advance()
        vm.setAdminEmail("admin@acme.io"); vm.setPassword("password123"); vm.setConfirmPassword("password123")
        vm.advance()
        assertEquals(5, vm.ui.value.step)

        var left = false
        compose.setContent {
            LokipsTheme(darkTheme = false) {
                CompositionLocalProvider(LocalToastController provides ToastController()) {
                    CreateCompanyScreen(onBack = { left = true }, onCreated = {}, vm = vm)
                }
            }
        }
        compose.onRoot().captureRoboImage("screenshots/blank67/company_code_step_light.png")
        compose.activity.onBackPressedDispatcher.onBackPressed()
        compose.waitForIdle()

        assertEquals(4, vm.ui.value.step)
        assertEquals(false, left)
        assertEquals("admin@acme.io", vm.ui.value.adminEmail)
        assertEquals("password123", vm.ui.value.password)
        compose.onRoot().captureRoboImage("screenshots/blank67/company_code_back_light.png")
    }

    @Test
    fun `a company ID taken while the code was pending goes back to step 1 with the server's words`() {
        val taken = ApiError.Conflict("username @acmelabs was just taken — go back and choose another")
        val session = mockk<SessionManager>(relaxed = true) {
            every { isSignedIn } returns false
            every { user } returns null
            every { lastError } returns MutableStateFlow(null)
            coEvery { confirmEmailOtp(any(), any()) } throws taken
        }
        val vm = CreateCompanyViewModel(
            context = RuntimeEnvironment.getApplication(),
            companyRepository = mockk(relaxed = true),
            uploadRepository = mockk(relaxed = true),
            authRepository = mockk(relaxed = true) {
                coEvery { usernameAvailable(any()) } returns UsernameAvailabilityResponse(true, null)
            },
            sessionManager = session,
            draftStore = mockk(relaxed = true),
        )
        vm.setName("Acme Labs"); vm.setUsername("acmelabs"); vm.setIndustry("Technology"); vm.setSize("1-10 employees")
        vm.advance()
        vm.setEmail("hello@acme.io"); vm.setCity("Pune")
        vm.advance()
        vm.setDescription("We build things.")
        vm.advance()
        vm.setAdminEmail("admin@acme.io"); vm.setPassword("password123"); vm.setConfirmPassword("password123")
        vm.advance()
        vm.setVerificationCode("123456")
        vm.advance()
        assertEquals(1, vm.ui.value.step)

        compose.setContent {
            LokipsTheme(darkTheme = false) {
                CompositionLocalProvider(LocalToastController provides ToastController()) {
                    CreateCompanyScreen(onBack = {}, onCreated = {}, vm = vm)
                }
            }
        }
        compose.onNodeWithText(taken.reason).assertIsDisplayed()
        compose.onRoot().captureRoboImage("screenshots/blank67/company_username_taken_light.png")
    }

    // ── Post cards: Share (B6, P-c) ──────────────────────────────────────

    private fun cardPost(id: String, media: List<String>) = Post(
        id = id, userId = "u-$id", authorName = "Maya", authorHandle = "maya.codes", content = "Post $id",
        media = media, mediaType = if (media.isEmpty()) null else PostMediaType.IMAGE, hashtags = emptyList(),
        replySettings = ReplySettings(ReplyPermission.EVERYONE, true),
        timestamp = "", createdAt = 1_750_000_000_000L, likes = 1, reposts = 0, comments = 0, shares = 0, impressions = 3,
    )

    @Test
    fun `a media post's Share opens the Send screen, a text-only post keeps the share sheet`() {
        val sent = mutableListOf<Post>()
        val store = FeedStore(mockk(relaxed = true), object : Haptics { override fun lightTap() {} }, CoroutineScope(Dispatchers.Unconfined))
        compose.setContent {
            LokipsTheme(darkTheme = false) {
                CompositionLocalProvider(
                    LocalFeedStore provides store,
                    LocalSendPost provides { p: Post -> sent += p },
                ) {
                    Column {
                        Box(Modifier.testTag("photo-post")) { PostActionsBar(cardPost("photo", listOf(Blank67Fixtures.PHOTO_URL))) }
                        Box(Modifier.testTag("text-post")) { PostActionsBar(cardPost("text", emptyList())) }
                    }
                }
            }
        }
        compose.onNode(hasContentDescription("Share") and hasAnyAncestor(hasTestTag("photo-post"))).performClick()
        assertEquals(listOf("photo"), sent.map { it.id })
        assertEquals(null, shadowOf(compose.activity).nextStartedActivity)

        compose.onNode(hasContentDescription("Share") and hasAnyAncestor(hasTestTag("text-post"))).performClick()
        assertEquals(1, sent.size)
        assertEquals(Intent.ACTION_CHOOSER, shadowOf(compose.activity).nextStartedActivity?.action)
    }
}
