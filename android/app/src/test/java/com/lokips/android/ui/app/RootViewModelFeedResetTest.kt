package com.lokips.android.ui.app

import com.lokips.android.core.network.AuthEventBus
import com.lokips.android.data.model.User
import com.lokips.android.store.AuthPhase
import com.lokips.android.store.FeedStore
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.ToastController
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Before
import org.junit.Test

/**
 * The feed cache belongs to one account: it is cleared on sign-out and when a
 * different account signs in (an account switch), never for the same account.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class RootViewModelFeedResetTest {

    @Before fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @After fun tearDown() {
        Dispatchers.resetMain()
    }

    private fun user(id: String): User = mockk { every { this@mockk.id } returns id }

    @Test fun the_feed_is_reset_on_sign_out_and_on_a_switch_to_another_account() {
        val phase = MutableStateFlow<AuthPhase>(AuthPhase.Bootstrapping)
        val session = mockk<SessionManager>(relaxed = true)
        every { session.phase } returns phase
        val feed = mockk<FeedStore>(relaxed = true)
        RootViewModel(
            session, mockk(relaxed = true), mockk(relaxed = true), mockk(relaxed = true),
            AuthEventBus(), ToastController(), feed, mockk(relaxed = true),
        )

        phase.value = AuthPhase.SignedIn(user("a"))
        phase.value = AuthPhase.SignedIn(user("a")) // profile edit: same account
        verify(exactly = 0) { feed.reset() }

        // Switch: Bootstrapping in between, or straight from one to the other.
        phase.value = AuthPhase.Bootstrapping
        phase.value = AuthPhase.SignedIn(user("b"))
        verify(exactly = 1) { feed.reset() }
        phase.value = AuthPhase.SignedIn(user("c"))
        verify(exactly = 2) { feed.reset() }

        phase.value = AuthPhase.SignedOut
        verify(exactly = 3) { feed.reset() }
        // Signing in after a sign-out: already clear, nothing more to reset.
        phase.value = AuthPhase.SignedIn(user("d"))
        verify(exactly = 3) { feed.reset() }
    }
}
