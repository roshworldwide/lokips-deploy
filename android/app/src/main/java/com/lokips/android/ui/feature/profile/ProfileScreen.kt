package com.lokips.android.ui.feature.profile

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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.RemoveRedEye
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.data.model.User
import com.lokips.android.data.model.UserType
import com.lokips.android.ui.components.EmptyStateView
import com.lokips.android.ui.components.LocalToastController
import com.lokips.android.ui.components.SubscriptionBadge
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.components.VerifiedBadge
import com.lokips.android.ui.feature.feed.PostCardView
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.launch

/** User profile — port of iOS `ProfileView`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(
    username: String,
    onOpenPost: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onOpenFollowers: (String) -> Unit,
    onOpenFollowing: (String) -> Unit,
    onOpenProfileViews: (String) -> Unit,
    onOpenEdit: () -> Unit,
    onOpenConversation: (String) -> Unit,
    onOpenDrawer: (() -> Unit)? = null,
    onBack: (() -> Unit)? = null,
    viewModel: ProfileViewModel = hiltViewModel(),
) {
    val colors = LokipsTheme.colors
    val toast = LocalToastController.current
    val scope = rememberCoroutineScope()
    LaunchedEffect(username) { viewModel.load(username) }
    val ui by viewModel.ui.collectAsStateWithLifecycle()
    val posts by viewModel.posts.collectAsStateWithLifecycle()
    val reposts by viewModel.reposts.collectAsStateWithLifecycle()
    val user = ui.user
    val isSelf = user != null && user.id == viewModel.currentUserId

    Column(Modifier.fillMaxSize().background(colors.background)) {
        TopAppBar(
            title = { Text(user?.name ?: "Profile", style = LokipsType.sans(17, FontWeight.SemiBold), color = colors.ink, maxLines = 1) },
            navigationIcon = {
                when {
                    onBack != null -> IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back", tint = colors.ink) }
                    onOpenDrawer != null -> IconButton(onClick = onOpenDrawer) { Icon(Icons.Filled.Menu, "Open navigation", tint = colors.ink) }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.background),
        )
        HorizontalDivider(color = colors.border)

        when {
            ui.notFound -> EmptyStateView(
                icon = Icons.Outlined.RemoveRedEye,
                title = "User not found",
                message = "The account @$username doesn't exist on Lokips.",
                modifier = Modifier.padding(top = 40.dp),
            )
            user == null -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = colors.blue) }
            else -> LazyColumn(Modifier.fillMaxSize()) {
                item { ProfileHeader(user, ui.isFollowing, ui.followersCount, ui.followPending, ui.isVerifying, isSelf, onOpenFollowers, onOpenFollowing, onOpenProfileViews, onOpenEdit, onFollow = viewModel::toggleFollow, onVerify = { viewModel.verify { msg -> toast.show(msg) } }, onMessage = { scope.launch { viewModel.openConversation()?.let(onOpenConversation) } }) }
                item { ProfileTabBar(ui.tab, viewModel::selectTab) }

                when (ui.tab) {
                    ProfileTab.POSTS -> {
                        if (posts.isEmpty()) {
                            item { EmptyStateView(Icons.Outlined.MailOutline, "No posts yet", modifier = Modifier.padding(top = 24.dp)) }
                        } else {
                            items(posts, key = { it.id }) { post ->
                                PostCardView(post, onOpenDetail = { onOpenPost(it.id) }, onOpenProfile = onOpenProfile, onOpenHashtag = onOpenHashtag)
                                if (post.id == posts.lastOrNull()?.id) LaunchedEffect(post.id) { viewModel.loadMorePosts() }
                            }
                        }
                    }
                    ProfileTab.REPOSTS -> {
                        if (reposts.isEmpty()) {
                            item { EmptyStateView(Icons.Outlined.MailOutline, "No reposts yet", message = "Posts they reposted will show up here.", modifier = Modifier.padding(top = 32.dp)) }
                        } else {
                            items(reposts, key = { it.id }) { post ->
                                PostCardView(post, onOpenDetail = { onOpenPost(it.id) }, onOpenProfile = onOpenProfile, onOpenHashtag = onOpenHashtag)
                            }
                        }
                    }
                    ProfileTab.PROJECTS -> {
                        if (ui.projects.isEmpty()) {
                            item { EmptyStateView(Icons.Outlined.MailOutline, "No projects yet", message = "Published tools will show up here.", modifier = Modifier.padding(top = 32.dp)) }
                        } else {
                            items(ui.projects, key = { it.id }) { tool ->
                                RowItem(title = tool.name, subtitle = tool.category, avatarName = null, avatarUrl = null) {}
                            }
                        }
                    }
                    ProfileTab.CLUBS -> {
                        if (ui.clubs.isEmpty()) {
                            item { EmptyStateView(Icons.Outlined.MailOutline, "No clubs yet", message = "Clubs they've joined will show up here.", modifier = Modifier.padding(top = 32.dp)) }
                        } else {
                            items(ui.clubs, key = { it.id }) { club ->
                                RowItem(title = club.name, subtitle = "${club.memberCount} ${if (club.memberCount == 1) "member" else "members"}", avatarName = club.name, avatarUrl = club.avatar) {}
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ProfileHeader(
    user: User,
    isFollowing: Boolean,
    followersCount: Int,
    followPending: Boolean,
    isVerifying: Boolean,
    isSelf: Boolean,
    onOpenFollowers: (String) -> Unit,
    onOpenFollowing: (String) -> Unit,
    onOpenProfileViews: (String) -> Unit,
    onOpenEdit: () -> Unit,
    onFollow: () -> Unit,
    onVerify: () -> Unit,
    onMessage: () -> Unit,
) {
    val colors = LokipsTheme.colors
    Column {
        // Banner + overlapping avatar
        Box(Modifier.fillMaxWidth().height(140.dp)) {
            if (!user.banner.isNullOrBlank()) {
                AsyncImage(user.banner, null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            } else {
                Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(colors.blue.copy(alpha = 0.18f), colors.blue.copy(alpha = 0.05f)))))
            }
            Box(Modifier.align(Alignment.BottomStart).offset(x = 16.dp, y = 40.dp)) {
                Box(Modifier.clip(CircleShape).border(4.dp, colors.background, CircleShape)) {
                    UserAvatar(user.name, user.avatar, size = 80.dp)
                }
            }
        }

        // Action row (right-aligned)
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
            Spacer(Modifier.weight(1f))
            if (isSelf) {
                Pill("Edit Profile", filled = false, onClick = onOpenEdit)
            } else {
                Icon(Icons.Outlined.MailOutline, "Message", tint = colors.ink, modifier = Modifier.size(36.dp).clip(CircleShape).border(1.dp, colors.border, CircleShape).clickable { onMessage() }.padding(8.dp))
                Spacer(Modifier.size(8.dp))
                Pill(if (isFollowing) "Following" else "Follow", filled = !isFollowing, enabled = !followPending, onClick = onFollow)
            }
        }

        Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(user.name, style = LokipsType.sans(22, FontWeight.Bold), color = colors.ink)
                if (user.type == UserType.COMPANY) {
                    Text("Organization", style = LokipsType.sans(10, FontWeight.Bold), color = colors.muted, modifier = Modifier.clip(RoundedCornerShape(50)).background(colors.hover).padding(horizontal = 7.dp, vertical = 2.dp))
                }
                SubscriptionBadge(user.subscriptionTier, size = 18.dp)
                if (user.isVerified) {
                    VerifiedBadge(user.type, size = 18.dp)
                } else if (isSelf) {
                    Text("Verify", style = LokipsType.sans(12, FontWeight.SemiBold), color = colors.blue, modifier = Modifier.clip(RoundedCornerShape(50)).border(1.dp, colors.blue, RoundedCornerShape(50)).clickable(enabled = !isVerifying) { onVerify() }.padding(horizontal = 10.dp, vertical = 3.dp))
                }
            }
            Text("@${user.username}", style = LokipsType.sans(15), color = colors.muted)

            if (user.openToWork || user.isHiring) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                    if (user.openToWork) StatusBadge("🟢 Open to Work", colors.success)
                    if (user.isHiring) StatusBadge("🟣 Hiring", Color(0xFF7856FF))
                }
            }
            if (user.type == UserType.COMPANY && !user.tagline.isNullOrEmpty()) {
                Text(user.tagline!!, style = LokipsType.sans(16, FontWeight.Medium), color = colors.ink, modifier = Modifier.padding(top = 6.dp))
            }
            if (user.bio.isNotEmpty()) {
                Text(user.bio, style = LokipsType.sans(15), color = colors.ink, modifier = Modifier.padding(top = 8.dp))
            }

            FlowRow(modifier = Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                user.currentRole?.takeIf { it.isNotEmpty() }?.let { meta("💼 $it" + (user.professionalCompany?.let { c -> " at $c" } ?: "")) }
                user.location?.takeIf { it.isNotEmpty() }?.let { meta("📍 $it") }
                user.website?.takeIf { it.isNotEmpty() }?.let { Text("🔗 " + it.removePrefix("https://").removePrefix("http://"), style = LokipsType.sans(14), color = colors.blue) }
                meta("📅 Joined ${RelativeTime.short(user.createdAt)}")
            }

            Row(horizontalArrangement = Arrangement.spacedBy(16.dp), modifier = Modifier.padding(top = 12.dp)) {
                CountStat(followersCount, "Followers") { onOpenFollowers(user.id) }
                CountStat(user.following, "Following") { onOpenFollowing(user.id) }
            }

            if (isSelf) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.padding(top = 10.dp).clickable { onOpenProfileViews(user.id) }) {
                    Icon(Icons.Outlined.RemoveRedEye, null, tint = colors.blue, modifier = Modifier.size(16.dp))
                    Text("See who viewed your profile", style = LokipsType.sans(14, FontWeight.SemiBold), color = colors.blue)
                }
            }
        }
    }
}

@Composable
private fun meta(text: String) {
    Text(text, style = LokipsType.sans(14), color = LokipsTheme.colors.muted)
}

@Composable
private fun StatusBadge(text: String, color: Color) {
    Text(text, style = LokipsType.sans(11, FontWeight.SemiBold), color = color, modifier = Modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.12f)).padding(horizontal = 8.dp, vertical = 3.dp))
}

@Composable
private fun CountStat(count: Int, label: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.clickable { onClick() }) {
        Text("$count", style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
        Text(label, style = LokipsType.sans(14), color = colors.muted)
    }
}

@Composable
private fun Pill(text: String, filled: Boolean, enabled: Boolean = true, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Text(
        text, style = LokipsType.sans(14, FontWeight.Bold),
        color = if (filled) colors.onBrand else colors.ink,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(if (filled) colors.blue else Color.Transparent)
            .border(1.dp, if (filled) Color.Transparent else colors.border, RoundedCornerShape(50))
            .clickable(enabled = enabled) { onClick() }
            .padding(horizontal = 20.dp, vertical = 8.dp),
    )
}

@Composable
private fun ProfileTabBar(selected: ProfileTab, onSelect: (ProfileTab) -> Unit) {
    val colors = LokipsTheme.colors
    Row(Modifier.fillMaxWidth().padding(top = 12.dp)) {
        ProfileTab.entries.forEach { tab ->
            val isSel = tab == selected
            Column(
                modifier = Modifier.weight(1f).clickable { onSelect(tab) }.padding(top = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(tab.name.lowercase().replaceFirstChar { it.uppercase() }, style = LokipsType.sans(15, if (isSel) FontWeight.Bold else FontWeight.Normal), color = if (isSel) colors.ink else colors.muted)
                Box(Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(50)).background(if (isSel) colors.blue else Color.Transparent))
            }
        }
    }
}

@Composable
private fun RowItem(title: String, subtitle: String?, avatarName: String?, avatarUrl: String?, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Column {
        Row(Modifier.fillMaxWidth().clickable { onClick() }.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (avatarName != null) UserAvatar(avatarName, avatarUrl, size = 40.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = LokipsType.sans(16, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                if (!subtitle.isNullOrEmpty()) Text(subtitle, style = LokipsType.sans(13), color = colors.muted)
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = colors.muted, modifier = Modifier.size(18.dp))
        }
        HorizontalDivider(color = colors.border)
    }
}
