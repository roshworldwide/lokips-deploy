package com.lokips.android.ui.app

import androidx.lifecycle.ViewModel
import com.lokips.android.core.push.DeepLinkBus
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject

/** Exposes the singleton [DeepLinkBus] to MainScaffold for notification-tap routing. */
@HiltViewModel
class DeepLinkViewModel @Inject constructor(val bus: DeepLinkBus) : ViewModel()
