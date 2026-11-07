package com.lokips.android.ui.app

import androidx.lifecycle.ViewModel
import com.lokips.android.core.push.DeepLinkBus
import com.lokips.android.core.refer.ReferInviteStore
import com.lokips.android.data.repository.ReferRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject

/**
 * Exposes the singleton [DeepLinkBus] to MainScaffold for notification-tap
 * routing, plus what an `/invite/{code}` link needs to resolve: somewhere to
 * keep the code, and the lookup that turns it into a profile to open.
 */
@HiltViewModel
class DeepLinkViewModel @Inject constructor(
    val bus: DeepLinkBus,
    val inviteStore: ReferInviteStore,
    val referRepository: ReferRepository,
) : ViewModel()
