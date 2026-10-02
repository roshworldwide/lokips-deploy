package com.lokips.android.ui.feature.saved

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.core.network.userMessage
import com.lokips.android.data.model.InnovationIdea
import com.lokips.android.data.model.LTopic
import com.lokips.android.data.model.Opinion
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Tool
import com.lokips.android.data.repository.InnovationRepository
import com.lokips.android.data.repository.OpinionRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ToolRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class SavedTab { POSTS, TOOLS, IDEAS, OPINIONS }

/** Saved-bookmarks VM — port of iOS `SavedView` (posts / tools / ideas tabs), plus Opinions. */
@HiltViewModel
class SavedViewModel @Inject constructor(
    private val postRepository: PostRepository,
    private val toolRepository: ToolRepository,
    private val innovationRepository: InnovationRepository,
    private val opinionRepository: OpinionRepository,
) : ViewModel() {

    data class UiState(
        val tab: SavedTab = SavedTab.POSTS,
        val posts: List<Post> = emptyList(),
        val tools: List<Tool> = emptyList(),
        val ideas: List<InnovationIdea> = emptyList(),
        val savedTopics: List<LTopic> = emptyList(),
        val savedOpinions: List<Opinion> = emptyList(),
        val isLoading: Boolean = false,
        val error: String? = null,
    )

    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun selectTab(tab: SavedTab) {
        if (_ui.value.tab == tab) return
        _ui.update { it.copy(tab = tab) }
    }

    /** Load the active tab (called from the screen on tab change). */
    fun loadCurrent() {
        when (_ui.value.tab) {
            SavedTab.POSTS -> loadPosts()
            SavedTab.TOOLS -> loadTools()
            SavedTab.IDEAS -> loadIdeas()
            SavedTab.OPINIONS -> loadOpinions()
        }
    }

    private fun loadPosts() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.posts.isEmpty(), error = null) }
            runCatching { postRepository.savedPosts(cursor = null) }
                .onSuccess { page -> _ui.update { it.copy(posts = page.items, isLoading = false, error = null) } }
                .onFailure { e -> _ui.update { it.copy(isLoading = false, error = e.message ?: "Failed to load saved posts") } }
        }
    }

    private fun loadTools() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.tools.isEmpty(), error = null) }
            runCatching { toolRepository.savedByMe() }
                .onSuccess { tools -> _ui.update { it.copy(tools = tools, isLoading = false, error = null) } }
                .onFailure { e -> _ui.update { it.copy(isLoading = false, error = e.message ?: "Failed to load saved tools") } }
        }
    }

    private fun loadIdeas() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.ideas.isEmpty(), error = null) }
            // No /innovation/ideas/saved endpoint — client-side filter on isSaved
            // (the idea set is small), mirroring iOS `loadIdeas`.
            runCatching { innovationRepository.list(limit = 200) }
                .onSuccess { all -> _ui.update { it.copy(ideas = all.filter { idea -> idea.isSaved }, isLoading = false, error = null) } }
                .onFailure { e -> _ui.update { it.copy(isLoading = false, error = e.message ?: "Failed to load saved ideas") } }
        }
    }

    /** Saved L.Topics and saved opinions — saved independently, listed in two groups. */
    private fun loadOpinions() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.savedTopics.isEmpty() && it.savedOpinions.isEmpty(), error = null) }
            runCatching { opinionRepository.saved() }
                .onSuccess { r -> _ui.update { it.copy(savedTopics = r.topics, savedOpinions = r.opinions, isLoading = false, error = null) } }
                .onFailure { e -> _ui.update { it.copy(isLoading = false, error = e.userMessage("Couldn't load saved opinions.")) } }
        }
    }
}
