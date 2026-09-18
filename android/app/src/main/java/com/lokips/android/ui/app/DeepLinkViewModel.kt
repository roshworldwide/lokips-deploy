package com.lokips.android.ui.app

import androidx.lifecycle.ViewModel
import com.lokips.android.core.push.DeepLinkBus
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject

@HiltViewModel
class DeepLinkViewModel @Inject constructor(val bus: DeepLinkBus) : ViewModel()
