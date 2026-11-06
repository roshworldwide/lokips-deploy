package com.lokips.android.ui.feature.refer

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.ReferClaimDto
import com.lokips.android.data.model.ReferDiwaliDto
import com.lokips.android.data.model.ReferHubDto
import com.lokips.android.data.model.ReferJoiningDto
import com.lokips.android.data.repository.ReferRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID
import javax.inject.Inject

/**
 * One view-model for the whole section, handed to every screen as a parameter.
 *
 * The pack's second post-mortem is why it is shared rather than one per page:
 * a pushed screen that builds its own state crashes the moment it is opened
 * from somewhere the author did not think of. Here the hub, the two campaign
 * pages and both pop-ups read the same three flows, and a claim refreshes all
 * of them at once — so the hub can never still say "Ready to claim" after the
 * page behind it has been claimed.
 */
@HiltViewModel
class ReferViewModel @Inject constructor(
    private val repo: ReferRepository,
) : ViewModel() {

    /** Loading / loaded / failed, for one request. */
    sealed interface Remote<out T> {
        data object Loading : Remote<Nothing>
        data class Ready<T>(val value: T) : Remote<T>
        data class Failed(val message: String) : Remote<Nothing>

        /**
         * The route is not there (404). Part C of the pack is unbuilt, so every
         * GET in this section 404s in production — and "Couldn't load this."
         * with a Try again button is a lie about a route that does not exist,
         * which is what the section looked like on a live phone. Rendered as
         * "Coming soon", and it heals itself the day the API answers.
         */
        data object Unavailable : Remote<Nothing>
    }

    private val _hub = MutableStateFlow<Remote<ReferHubDto>>(Remote.Loading)
    val hub: StateFlow<Remote<ReferHubDto>> = _hub.asStateFlow()

    private val _joining = MutableStateFlow<Remote<ReferJoiningDto>>(Remote.Loading)
    val joining: StateFlow<Remote<ReferJoiningDto>> = _joining.asStateFlow()

    private val _diwali = MutableStateFlow<Remote<ReferDiwaliDto>>(Remote.Loading)
    val diwali: StateFlow<Remote<ReferDiwaliDto>> = _diwali.asStateFlow()

    /** What the "Your gift" pop-up is doing, for whichever campaign opened it. */
    sealed interface ClaimPhase {
        data object Closed : ClaimPhase
        data class Waiting(val campaign: String, val key: String) : ClaimPhase
        data class Opening(val campaign: String, val key: String) : ClaimPhase
        data class Opened(val campaign: String, val claim: ReferClaimDto) : ClaimPhase
        data class Failed(val campaign: String, val key: String) : ClaimPhase
        /** The server said no. The page reloads and shows [message] as a toast. */
        data class Refused(val message: String) : ClaimPhase
    }

    private val _claim = MutableStateFlow<ClaimPhase>(ClaimPhase.Closed)
    val claim: StateFlow<ClaimPhase> = _claim.asStateFlow()

    fun loadHub() = load(_hub) { repo.hub() }

    fun loadJoining() = load(_joining) { repo.joining() }

    fun loadDiwali() = load(_diwali) { repo.diwali() }

    private fun <T> load(into: MutableStateFlow<Remote<T>>, block: suspend () -> T) {
        viewModelScope.launch {
            if (into.value !is Remote.Ready) into.value = Remote.Loading
            runCatching { block() }
                .onSuccess { into.value = Remote.Ready(it) }
                .onFailure {
                    into.value = if (it is com.lokips.android.core.network.ApiError.NotFound) {
                        Remote.Unavailable
                    } else {
                        Remote.Failed(it.message ?: "Couldn't load this.")
                    }
                }
        }
    }

    /**
     * Open the pop-up. The idempotency key is made **here**, once, and kept
     * across every retry of this pop-up: a claim that times out after the
     * server drew a gift must come back as the same gift, never a second one
     * (C6.1).
     */
    fun openGift(campaign: String) {
        _claim.value = ClaimPhase.Waiting(campaign, UUID.randomUUID().toString())
    }

    fun closeGift() {
        val wasOpened = _claim.value is ClaimPhase.Opened
        _claim.value = ClaimPhase.Closed
        // Closing after the gift is shown reloads both the page and the hub,
        // so neither is left offering a claim that has happened (A12.7).
        if (wasOpened) refreshAll()
    }

    /** Tap the box. Safe to call again after a failure: same key, same gift. */
    fun drawGift() {
        val phase = _claim.value
        val campaign: String
        val key: String
        when (phase) {
            is ClaimPhase.Waiting -> { campaign = phase.campaign; key = phase.key }
            is ClaimPhase.Failed -> { campaign = phase.campaign; key = phase.key }
            else -> return
        }
        _claim.value = ClaimPhase.Opening(campaign, key)
        viewModelScope.launch {
            runCatching { repo.claim(campaign, key) }
                .onSuccess { _claim.value = ClaimPhase.Opened(campaign, it) }
                .onFailure { e ->
                    // A refusal (already claimed, no longer eligible, ended) is
                    // final: close the pop-up and reload. Anything else — no
                    // connection, a 5xx — keeps the key so the same claim can
                    // be retried.
                    if (e is com.lokips.android.core.network.ApiError.Network ||
                        e is com.lokips.android.core.network.ApiError.Server
                    ) {
                        _claim.value = ClaimPhase.Failed(campaign, key)
                    } else {
                        _claim.value = ClaimPhase.Refused(e.message ?: "You've already claimed this gift.")
                        refreshAll()
                    }
                }
        }
    }

    /** The toast for a refusal has been shown; stop showing it again on recomposition. */
    fun clearRefusal() {
        if (_claim.value is ClaimPhase.Refused) _claim.value = ClaimPhase.Closed
    }

    private fun refreshAll() {
        loadHub()
        if (_joining.value is Remote.Ready) loadJoining()
        if (_diwali.value is Remote.Ready) loadDiwali()
    }
}
