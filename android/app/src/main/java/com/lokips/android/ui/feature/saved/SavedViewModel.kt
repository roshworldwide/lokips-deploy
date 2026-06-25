package com.lokips.android.ui.feature.saved

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.lokips.android.data.model.InnovationIdea
import com.lokips.android.data.model.Post
import com.lokips.android.data.model.Tool
import com.lokips.android.data.repository.InnovationRepository
import com.lokips.android.data.repository.PostRepository
import com.lokips.android.data.repository.ToolRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class SavedTab { POSTS, TOOLS, IDEAS }

/** Saved-bookmarks VM — port of iOS `SavedView` (posts / tools / ideas tabs). */
@HiltViewModel
class SavedViewModel @Inject constructor(
    private val postRepository: PostRepository,
    private val toolRepository: ToolRepository,
    private val innovationRepository: InnovationRepository,
) : ViewModel() {

    data class UiState(
        val tab: SavedTab = SavedTab.POSTS,
        val posts: List<Post> = emptyList(),
        val tools: List<Tool> = emptyList(),
        val ideas: List<InnovationIdea> = emptyList(),
        val isLoading: Boolean = false,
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
        }
    }

    private fun loadPosts() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.posts.isEmpty()) }
            val saved = runCatching { postRepository.savedPosts(cursor = null) }.getOrNull()?.items
            _ui.update { it.copy(posts = saved ?: it.posts, isLoading = false) }
        }
    }

    private fun loadTools() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.tools.isEmpty()) }
            val tools = runCatching { toolRepository.savedByMe() }.getOrNull()
            _ui.update { it.copy(tools = tools ?: it.tools, isLoading = false) }
        }
    }

    private fun loadIdeas() {
        viewModelScope.launch {
            _ui.update { it.copy(isLoading = it.ideas.isEmpty()) }
            // No /innovation/ideas/saved endpoint — client-side filter on isSaved
            // (the idea set is small), mirroring iOS `loadIdeas`.
            val all = runCatching { innovationRepository.list(limit = 200) }.getOrNull().orEmpty()
            _ui.update { it.copy(ideas = all.filter { idea -> idea.isSaved }, isLoading = false) }
        }
    }
}
