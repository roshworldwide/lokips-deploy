package com.lokips.android.ui.feature.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.SessionManager
import com.lokips.android.ui.components.BotBadge
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.lokipsCard
import com.lokips.android.ui.theme.LokipsShapes
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

/** Onboarding steps — port of iOS `OnboardingView.Step`. */
enum class OnboardingStep { INTERESTS, FOLLOW }

data class OnboardingUiState(
    val step: OnboardingStep = OnboardingStep.INTERESTS,
    val selectedInterests: Set<String> = emptySet(),
    val followedUserIds: Set<String> = emptySet(),
    val suggestedUsers: List<User> = emptyList(),
    val isSubmitting: Boolean = false,
)

@HiltViewModel
class OnboardingViewModel @Inject constructor(
    private val sessionManager: SessionManager,
    private val userRepository: UserRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(OnboardingUiState())
    val state: StateFlow<OnboardingUiState> = _state.asStateFlow()

    private var loadedSuggestions = false

    /**
     * Accounts to follow at signup: Lokips' own accounts first, for everyone,
     * then accounts matched to the interests chosen on the previous step
     * (client 2026-08-10). This used to call `search("a")`, which just returned
     * whoever happened to have an "a" in their name.
     */
    fun loadSuggestions() {
        if (loadedSuggestions) return
        loadedSuggestions = true
        viewModelScope.launch {
            val selfId = sessionManager.user?.id
            val users = runCatching {
                userRepository.suggested(
                    limit = 12,
                    interests = _state.value.selectedInterests.toList(),
                    context = "signup",
                )
            }.getOrNull().orEmpty()
            _state.value = _state.value.copy(suggestedUsers = users.filter { it.id != selfId })
        }
    }

    fun toggleInterest(topic: String) {
        val cur = _state.value.selectedInterests
        _state.value = _state.value.copy(
            selectedInterests = if (topic in cur) cur - topic else cur + topic,
        )
    }

    fun toggleFollow(userId: String) {
        val cur = _state.value.followedUserIds
        _state.value = _state.value.copy(
            followedUserIds = if (userId in cur) cur - userId else cur + userId,
        )
    }

    fun goToFollow() {
        _state.value = _state.value.copy(step = OnboardingStep.FOLLOW)
        loadSuggestions()
    }

    /** Completion POSTs onboarding; SessionManager updates the user → gate routes onward. */
    fun complete() {
        _state.value = _state.value.copy(isSubmitting = true)
        viewModelScope.launch {
            sessionManager.completeOnboarding(
                interests = _state.value.selectedInterests.toList(),
                follow = _state.value.followedUserIds.toList(),
            )
            _state.value = _state.value.copy(isSubmitting = false)
        }
    }
}

// Mirrors the web's TOPICS list (src/pages/Auth.tsx).
private val TOPICS = listOf(
    "AI & ML", "Web Dev", "Mobile Dev", "Blockchain", "Data Science",
    "Design", "DevOps", "Security", "Open Source", "Startups",
    "Gaming", "Finance", "Science", "Education", "Photography",
    "Technology", "Business", "News", "Creative", "Lifestyle",
)

/**
 * Two-step onboarding after signup — port of iOS `OnboardingView`. Step 1: pick
 * ≥3 interest topics (chips). Step 2: follow ≥3 suggested accounts. The primary
 * button stays disabled (blueDisabled) until the gate is met. Completion updates
 * the user and the root gate routes onward.
 */
@Composable
fun OnboardingScreen(
    onDone: () -> Unit = {},
    viewModel: OnboardingViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()

    OnboardingContent(
        state = state,
        onToggleInterest = viewModel::toggleInterest,
        onToggleFollow = viewModel::toggleFollow,
        onPrimary = {
            if (state.step == OnboardingStep.INTERESTS) viewModel.goToFollow() else viewModel.complete()
        },
    )
}

/**
 * Stateless body of [OnboardingScreen] — the two-step interests/follow card.
 * Extracted for headless rendering.
 */
@Composable
internal fun OnboardingContent(
    state: OnboardingUiState,
    onToggleInterest: (String) -> Unit,
    onToggleFollow: (String) -> Unit,
    onPrimary: () -> Unit,
) {
    val colors = LokipsTheme.colors

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 500.dp)
                .fillMaxWidth()
                .lokipsCard(padding = 32.dp),
        ) {
            when (state.step) {
                OnboardingStep.INTERESTS -> InterestsBody(state, onToggleInterest)
                OnboardingStep.FOLLOW -> FollowBody(state, onToggleFollow)
            }
            Footer(state, onPrimary)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun InterestsBody(state: OnboardingUiState, onToggle: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Text("What are you interested in?", style = LokipsType.sans(24, FontWeight.Bold), color = colors.ink, modifier = Modifier.padding(bottom = 8.dp))
        Text("Select topics to personalize your feed", style = LokipsType.sans(16), color = colors.muted, modifier = Modifier.padding(bottom = 24.dp))

        Column(
            modifier = Modifier
                .heightIn(max = 320.dp)
                .verticalScroll(rememberScrollState())
                .padding(bottom = 24.dp),
        ) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                TOPICS.forEach { topic ->
                    val selected = topic in state.selectedInterests
                    Text(
                        text = topic,
                        style = LokipsType.sans(14, FontWeight.Medium),
                        color = if (selected) colors.onBrand else colors.ink,
                        modifier = Modifier
                            .clip(LokipsShapes.pill)
                            .background(if (selected) colors.blue else Color.Transparent)
                            .border(1.dp, if (selected) colors.blue else colors.border, LokipsShapes.pill)
                            .clickable { onToggle(topic) }
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun FollowBody(state: OnboardingUiState, onToggle: (String) -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Text("Suggested accounts to follow", style = LokipsType.sans(24, FontWeight.Bold), color = colors.ink, modifier = Modifier.padding(bottom = 8.dp))
        Text("Follow at least 3 accounts", style = LokipsType.sans(16), color = colors.muted, modifier = Modifier.padding(bottom = 24.dp))

        Column(
            modifier = Modifier
                .heightIn(max = 360.dp)
                .verticalScroll(rememberScrollState())
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (state.suggestedUsers.isEmpty()) {
                Text(
                    "Loading suggestions…",
                    style = LokipsType.sans(15),
                    color = colors.muted,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp),
                )
            }
            // Lokips' own accounts sit at the top for every new user; anything
            // matched to their chosen interests follows under its own heading.
            val internal = state.suggestedUsers.filter { it.suggestionReason == "internal" }
            val recommended = state.suggestedUsers.filter { it.suggestionReason != "internal" }
            internal.forEach { user ->
                SuggestionRow(user, user.id in state.followedUserIds) { onToggle(user.id) }
            }
            if (recommended.isNotEmpty()) {
                Text(
                    "Recommended accounts",
                    style = LokipsType.sans(15, FontWeight.Bold),
                    color = colors.ink,
                    modifier = Modifier.padding(top = 8.dp),
                )
                recommended.forEach { user ->
                    SuggestionRow(user, user.id in state.followedUserIds) { onToggle(user.id) }
                }
            }
        }
    }
}

@Composable
private fun SuggestionRow(user: User, isFollowing: Boolean, onToggle: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .border(1.dp, colors.border, RoundedCornerShape(12.dp))
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        UserAvatar(name = user.name, imageUrl = user.avatar, size = 40.dp)
        Column(modifier = Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(user.name, style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                BotBadge(user.badgeLabel)
            }
            Text("@${user.username}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
            if (user.bio.isNotEmpty()) {
                Text(user.bio, style = LokipsType.sans(12), color = colors.muted, maxLines = 1)
            }
        }
        Box(
            modifier = Modifier
                .clip(LokipsShapes.pill)
                .background(if (isFollowing) Color.Transparent else colors.blue)
                .let { if (isFollowing) it.border(1.dp, colors.border, LokipsShapes.pill) else it }
                .clickable { onToggle() }
                .padding(horizontal = 12.dp, vertical = 6.dp),
        ) {
            Text(
                if (isFollowing) "Following" else "Follow",
                style = LokipsType.sans(14, FontWeight.Medium),
                color = if (isFollowing) colors.ink else colors.onBrand,
            )
        }
    }
}

@Composable
private fun Footer(state: OnboardingUiState, onPrimary: () -> Unit) {
    val colors = LokipsTheme.colors
    val canAdvance = when (state.step) {
        OnboardingStep.INTERESTS -> state.selectedInterests.size >= 3
        OnboardingStep.FOLLOW -> state.followedUserIds.size >= 3
    }
    val counterText = when (state.step) {
        OnboardingStep.INTERESTS ->
            if (state.selectedInterests.size < 3) "Select ${3 - state.selectedInterests.size} more"
            else "${state.selectedInterests.size} selected ✓"
        OnboardingStep.FOLLOW ->
            if (state.followedUserIds.size < 3) "Follow ${3 - state.followedUserIds.size} more"
            else "${state.followedUserIds.size} followed ✓"
    }
    val primaryTitle = if (state.step == OnboardingStep.INTERESTS) "Next →" else "Finish →"
    val enabled = canAdvance && !state.isSubmitting

    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(counterText, style = LokipsType.sans(14), color = colors.muted)
        Spacer(Modifier.weight(1f))
        Box(
            modifier = Modifier
                .clip(LokipsShapes.pill)
                .background(if (canAdvance) colors.blue else colors.blueDisabled)
                .let {
                    if (enabled) {
                        it.clickable { onPrimary() }
                    } else it
                }
                .padding(horizontal = 32.dp, vertical = 10.dp),
            contentAlignment = Alignment.Center,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (state.isSubmitting) {
                    CircularProgressIndicator(color = colors.onBrand, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
                }
                Text(primaryTitle, style = LokipsType.sans(14, FontWeight.Bold), color = colors.onBrand)
            }
        }
    }
}
