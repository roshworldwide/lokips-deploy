package com.lokips.android.ui.feature.feed

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Comment
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Repeat
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Mood
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.lokips.android.core.common.CompactNumber
import com.lokips.android.core.common.RelativeTime
import com.lokips.android.core.common.ReplyContent
import com.lokips.android.core.common.ShareLinks
import com.lokips.android.data.model.Reply
import com.lokips.android.ui.app.LocalCurrentUser
import com.lokips.android.ui.components.AuthorLine
import com.lokips.android.ui.components.BotBadge
import com.lokips.android.ui.components.HashtagText
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.InterFamily
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * The X-style reply thread — one conversation level, rendered identically
 * wherever replies appear. Port of web `PostReplyThread.tsx`, which the web app
 * mounts in exactly the same two places: the post page (`SinglePostPage`) and a
 * modal over the feed card (`Cards.tsx`).
 *
 * Android used to have two unrelated implementations of this: the X-style one
 * on [PostDetailScreen] and a flat Instagram-style comment list in the feed's
 * sheet, where a reply had no handle, no author badge, could not be replied to,
 * and could not be opened as its own post. Both surfaces now share these pieces
 * so they cannot drift apart again (client 2026-08-17).
 *
 * The model, in one line: **a reply is a full post**. It carries its own like,
 * repost, save and reply counts, and going deeper into a conversation is always
 * a tap that opens the next reply as its own post — never inline nesting.
 */

/**
 * Bridges a reply composer's attach buttons to the system media picker + the
 * upload pipeline. [pickImage]/[pickVideo] take (onPicked, onDone): onPicked
 * fires once the user has chosen something (start the spinner), onDone gets
 * (hosted url, error message) — exactly one is non-null.
 */
internal class ReplyAttachController(
    private val onPickImage: (onPicked: () -> Unit, onDone: (String?, String?) -> Unit) -> Unit,
    private val onPickVideo: (onPicked: () -> Unit, onDone: (String?, String?) -> Unit) -> Unit,
) {
    fun pickImage(onPicked: () -> Unit, onDone: (String?, String?) -> Unit) = onPickImage(onPicked, onDone)
    fun pickVideo(onPicked: () -> Unit, onDone: (String?, String?) -> Unit) = onPickVideo(onPicked, onDone)
}

// ── One reply ────────────────────────────────────────────────────────────

@Composable
internal fun ReplyRow(
    reply: Reply,
    isPending: Boolean,
    isFailed: Boolean,
    isAuthor: Boolean,
    canDelete: Boolean,
    onOpenProfile: (String) -> Unit,
    onOpenHashtag: (String) -> Unit,
    onLike: () -> Unit,
    onRepost: () -> Unit,
    onSave: () -> Unit,
    onDelete: () -> Unit,
    onSubmitNested: (String) -> Unit,
    /** Opens this reply as its own thread (X.com behaviour); null = disabled. */
    onOpenThread: (() -> Unit)? = null,
    /** True when this reply IS the one opened as a post (header row). */
    isFocused: Boolean = false,
    attach: ReplyAttachController? = null,
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    var showReplyBox by remember(reply.id) { mutableStateOf(false) }
    var nestedText by remember(reply.id) { mutableStateOf("") }
    // Any reply can be replied to at any depth — every reply is an
    // independent post (X.com threading; the old depth<4 cap is gone).
    val canReplyHere = !isPending && !isFailed
    val canOpenThread = onOpenThread != null && !isPending && !isFailed && !isFocused

    Column {
        // Flat, single-level row (pure X.com model — no nesting rails). Going
        // deeper into the conversation = tapping the row, which opens this
        // reply as its own post.
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
            Spacer(Modifier.width(16.dp))
            Row(
                modifier = Modifier
                    .weight(1f)
                    .then(
                        if (canOpenThread) {
                            Modifier.clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) { onOpenThread?.invoke() }
                        } else Modifier,
                    )
                    .padding(end = 16.dp)
                    .padding(vertical = 12.dp),
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                UserAvatar(
                    reply.authorName,
                    reply.authorAvatar,
                    size = 36.dp,
                    modifier = Modifier.clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                    ) { onOpenProfile(reply.authorHandle) },
                )
                Column(verticalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.weight(1f)) {
                    AuthorLine {
                        Text(
                            reply.authorName,
                            style = LokipsType.sans(14, FontWeight.SemiBold),
                            color = colors.ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.shrinkable().clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) { onOpenProfile(reply.authorHandle) },
                        )
                        BotBadge(reply.authorBadgeLabel)
                        if (isAuthor) {
                            Text(
                                "Author",
                                style = LokipsType.sans(10, FontWeight.SemiBold),
                                color = colors.muted,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(4.dp))
                                    .background(colors.hover)
                                    .padding(horizontal = 6.dp, vertical = 0.dp),
                            )
                        }
                        Text("@${reply.authorHandle}", style = LokipsType.sans(12), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.shrinkable())
                        Text("·", color = colors.muted)
                        Text(
                            // An in-flight reply has no server timestamp yet, and
                            // "sending…" is truer than a clock reading either way.
                            if (isPending) "sending…" else RelativeTime.short(reply.createdAt),
                            style = LokipsType.sans(12),
                            color = colors.muted,
                        )
                        if (isFailed) {
                            Text("· failed", style = LokipsType.sans(12), color = colors.error)
                        }
                    }
                    ReplyRichContent(content = reply.content, onOpenHashtag = onOpenHashtag, onOpenProfile = onOpenProfile)

                    // Full first-class post action bar for every reply — mirrors the
                    // post's own PostActionsBar (web UniversalPostActions): comment ·
                    // repost · like · share · save · (delete). Compact icons + counts.
                    if (!isFailed) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(top = 6.dp, end = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            // Comment — shows this reply's OWN direct-reply count (a
                            // reply is a full post) and toggles the inline composer.
                            ReplyAction(
                                icon = Icons.AutoMirrored.Outlined.Comment,
                                count = reply.repliesCount,
                                tint = colors.muted,
                                contentDescription = "Reply",
                                enabled = canReplyHere,
                                onClick = { showReplyBox = !showReplyBox },
                            )
                            // Repost — backend-backed (POST /replies/:id/repost).
                            ReplyAction(
                                icon = Icons.Filled.Repeat,
                                count = reply.reposts,
                                tint = if (reply.isReposted) colors.success else colors.muted,
                                contentDescription = "Repost",
                                enabled = !isPending,
                                onClick = onRepost,
                            )
                            // Like — backend-backed (POST /replies/:id/like).
                            ReplyAction(
                                icon = if (reply.isLiked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                                count = reply.likes,
                                tint = if (reply.isLiked) colors.like else colors.muted,
                                contentDescription = "Like",
                                enabled = !isPending,
                                onClick = onLike,
                            )
                            // Share — system share sheet with the canonical thread URL
                            // (iOS parity: the plain post link dumped recipients at the
                            // top of the post instead of on this reply).
                            ReplyAction(
                                icon = Icons.Outlined.Share,
                                count = null,
                                tint = colors.muted,
                                contentDescription = "Share",
                                onClick = { ShareLinks.send(context, ShareLinks.replyThread(reply.postId, reply.id)) },
                            )
                            // Save / bookmark — backend-backed (POST/DELETE /replies/:id/save).
                            ReplyAction(
                                icon = if (reply.isSaved) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder,
                                count = null,
                                tint = if (reply.isSaved) colors.blue else colors.muted,
                                contentDescription = "Save",
                                enabled = !isPending,
                                onClick = onSave,
                            )
                            // Delete — reply owner or post author only.
                            if (canDelete && !isPending) {
                                ReplyAction(
                                    icon = Icons.Filled.Delete,
                                    count = null,
                                    tint = colors.muted,
                                    contentDescription = "Delete",
                                    onClick = onDelete,
                                )
                            }
                        }
                    }

                    // No "View N replies" link: the whole row already opens this
                    // reply as its own post, and its reply count sits in the action
                    // row above (client 2026-07-29 — removed on web then, Android
                    // kept it until 2026-08-05).

                    if (showReplyBox) {
                        NestedReplyBox(
                            replyId = reply.id,
                            authorName = reply.authorName,
                            text = nestedText,
                            onTextChange = { nestedText = it },
                            onCancel = { showReplyBox = false; nestedText = "" },
                            // Receives the FULL content (prose + fenced code + media
                            // URLs, web format) built inside the box.
                            onSubmit = { content ->
                                onSubmitNested(content)
                                nestedText = ""
                                showReplyBox = false
                            },
                            attach = attach,
                        )
                    }
                }
            }
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 16.dp))
    }
}

/** One compact icon(+count) action in a reply's action bar — reply-scale port of
 *  PostActionsBar's private `Action`. */
@Composable
private fun ReplyAction(
    icon: ImageVector,
    count: Int?,
    tint: Color,
    contentDescription: String?,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(icon, contentDescription, tint = tint, modifier = Modifier.size(14.dp))
        if (count != null) {
            Text(CompactNumber.format(count), style = LokipsType.sans(12), color = tint)
        }
    }
}

// ── Composers ────────────────────────────────────────────────────────────

@Composable
private fun NestedReplyBox(
    replyId: String,
    authorName: String,
    text: String,
    onTextChange: (String) -> Unit,
    onCancel: () -> Unit,
    // Receives the FULL built content (prose + code + media, web format).
    onSubmit: (String) -> Unit,
    attach: ReplyAttachController?,
) {
    val colors = LokipsTheme.colors
    val draft = remember(replyId) { ReplyDraftAttachments() }
    val canReply = (text.trim().isNotEmpty() || draft.hasAny) && !draft.uploading

    Column(
        modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(colors.hover)
                .padding(10.dp),
        ) {
            if (text.isEmpty()) {
                Text("Reply to $authorName…", style = LokipsType.sans(14), color = colors.muted)
            }
            BasicTextField(
                value = text,
                onValueChange = onTextChange,
                textStyle = TextStyle(fontFamily = InterFamily, fontSize = 14.sp, color = colors.ink),
                cursorBrush = SolidColor(colors.blue),
                maxLines = 4,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        ReplyDraftPreviews(draft)

        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            ReplyToolbar(draft = draft, attach = attach, onEmoji = { onTextChange(text + it) })
            Box(Modifier.weight(1f))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Cancel",
                    style = LokipsType.sans(13, FontWeight.Medium),
                    color = colors.muted,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .clickable { draft.clear(); onCancel() }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                )
                Text(
                    "Reply",
                    style = LokipsType.sans(13, FontWeight.Bold),
                    color = colors.onBrand,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(if (canReply) colors.blue else colors.blueDisabled)
                        .clickable(enabled = canReply) {
                            onSubmit(draft.buildContent(text))
                            draft.clear()
                        }
                        .padding(horizontal = 14.dp, vertical = 6.dp),
                )
            }
        }
    }
}

@Composable
internal fun ReplyComposer(
    replyToHandle: String,
    isSubmitting: Boolean,
    onSubmit: (String) -> Unit,
    attach: ReplyAttachController? = null,
) {
    val colors = LokipsTheme.colors
    val currentUser = LocalCurrentUser.current
    var text by remember { mutableStateOf("") }
    val draft = remember { ReplyDraftAttachments() }
    val canReply = (text.trim().isNotEmpty() || draft.hasAny) && !draft.uploading

    Column(Modifier.fillMaxWidth().background(colors.surface)) {
        HorizontalDivider(color = colors.border)
        Row(
            modifier = Modifier.padding(horizontal = 16.dp).padding(top = 8.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            UserAvatar(currentUser?.name ?: "?", currentUser?.avatar, size = 40.dp)
            Column(Modifier.weight(1f)) {
                Box(Modifier.fillMaxWidth()) {
                    if (text.isEmpty()) {
                        Text("Reply to @$replyToHandle", style = LokipsType.sans(14), color = colors.muted)
                    }
                    BasicTextField(
                        value = text,
                        onValueChange = { text = it },
                        textStyle = TextStyle(fontFamily = InterFamily, fontSize = 14.sp, color = colors.ink),
                        cursorBrush = SolidColor(colors.blue),
                        maxLines = 4,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                ReplyDraftPreviews(draft, modifier = Modifier.padding(top = 8.dp))

                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ReplyToolbar(draft = draft, attach = attach, onEmoji = { text += it })
                    Box(Modifier.weight(1f))
                    Text(
                        "Reply",
                        style = LokipsType.sans(14, FontWeight.Bold),
                        color = colors.onBrand,
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(if (canReply && !isSubmitting) colors.blue else colors.blueDisabled)
                            .clickable(enabled = canReply && !isSubmitting) {
                                onSubmit(draft.buildContent(text))
                                text = ""
                                draft.clear()
                            }
                            .padding(horizontal = 18.dp, vertical = 8.dp),
                    )
                }
            }
        }
    }
}

// ── Rich-reply machinery (web-format attachments — see core/common/ReplyContent) ──

/** Per-composer attachment draft: one image, one video, any number of code snippets. */
internal class ReplyDraftAttachments {
    var imageUrl by mutableStateOf<String?>(null)
    var videoUrl by mutableStateOf<String?>(null)
    var uploading by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)
    var codeSnippets by mutableStateOf(listOf<ReplyContent.CodeSnippet>())

    val hasAny: Boolean get() = imageUrl != null || videoUrl != null || codeSnippets.isNotEmpty()

    /** Prose + fenced code + media URLs joined by blank lines — the web's exact format. */
    fun buildContent(text: String): String = ReplyContent.build(
        text = text,
        images = listOfNotNull(imageUrl),
        videos = listOfNotNull(videoUrl),
        codeSnippets = codeSnippets,
    )

    fun clear() {
        imageUrl = null
        videoUrl = null
        uploading = false
        error = null
        codeSnippets = emptyList()
    }
}

/** Attach toolbar — image · video · code snippet · emoji. */
@Composable
internal fun ReplyToolbar(
    draft: ReplyDraftAttachments,
    attach: ReplyAttachController?,
    onEmoji: (String) -> Unit,
) {
    val colors = LokipsTheme.colors
    var showCode by remember { mutableStateOf(false) }
    var showEmoji by remember { mutableStateOf(false) }

    Row(verticalAlignment = Alignment.CenterVertically) {
        ReplyToolbarIcon(Icons.Outlined.Image, "Attach image", enabled = !draft.uploading) {
            attach?.pickImage(
                { draft.uploading = true; draft.error = null },
                { url, err ->
                    draft.uploading = false
                    if (url != null) draft.imageUrl = url else draft.error = err
                },
            )
        }
        ReplyToolbarIcon(Icons.Outlined.Videocam, "Attach video", enabled = !draft.uploading) {
            attach?.pickVideo(
                { draft.uploading = true; draft.error = null },
                { url, err ->
                    draft.uploading = false
                    if (url != null) draft.videoUrl = url else draft.error = err
                },
            )
        }
        ReplyToolbarIcon(Icons.Outlined.Code, "Insert code snippet") { showCode = true }
        Box {
            ReplyToolbarIcon(Icons.Outlined.Mood, "Insert emoji") { showEmoji = true }
            DropdownMenu(expanded = showEmoji, onDismissRequest = { showEmoji = false }) {
                COMMON_EMOJIS.chunked(5).forEach { row ->
                    Row {
                        row.forEach { e ->
                            Text(
                                e,
                                fontSize = 20.sp,
                                modifier = Modifier.clickable { onEmoji(e) }.padding(6.dp),
                            )
                        }
                    }
                }
            }
        }
        if (draft.uploading) {
            CircularProgressIndicator(color = colors.blue, strokeWidth = 2.dp, modifier = Modifier.padding(start = 4.dp).size(14.dp))
        }
    }

    if (showCode) {
        CodeEditorDialog(
            onDismiss = { showCode = false },
            onAdd = { lang, code ->
                draft.codeSnippets = draft.codeSnippets + ReplyContent.CodeSnippet(lang, code)
                showCode = false
            },
        )
    }
}

@Composable
internal fun ReplyToolbarIcon(
    icon: ImageVector,
    contentDescription: String,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Icon(
        icon,
        contentDescription,
        tint = if (enabled) LokipsTheme.colors.blue else LokipsTheme.colors.muted,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .clickable(enabled = enabled) { onClick() }
            .padding(6.dp)
            .size(18.dp),
    )
}

/** Draft previews — attached image/video thumbnails, code chips, upload error. */
@Composable
internal fun ReplyDraftPreviews(draft: ReplyDraftAttachments, modifier: Modifier = Modifier) {
    val colors = LokipsTheme.colors
    if (draft.imageUrl == null && draft.videoUrl == null && draft.codeSnippets.isEmpty() && draft.error == null) return

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        draft.imageUrl?.let { url ->
            Box {
                AsyncImage(
                    model = url,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(96.dp).clip(RoundedCornerShape(10.dp)),
                )
                DraftRemoveBadge(Modifier.align(Alignment.TopEnd)) { draft.imageUrl = null }
            }
        }
        draft.videoUrl?.let {
            Box(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(Color.Black)
                    .heightIn(min = 72.dp),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.PlayArrow, "Attached video", tint = Color.White, modifier = Modifier.size(32.dp))
                DraftRemoveBadge(Modifier.align(Alignment.TopEnd)) { draft.videoUrl = null }
            }
        }
        draft.codeSnippets.forEachIndexed { index, snippet ->
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(colors.hover)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Outlined.Code, null, tint = colors.muted, modifier = Modifier.size(14.dp))
                Text(
                    snippet.language.ifBlank { "code" },
                    style = LokipsType.mono(12),
                    color = colors.ink,
                )
                Icon(
                    Icons.Filled.Close, "Remove snippet", tint = colors.muted,
                    modifier = Modifier
                        .size(14.dp)
                        .clickable { draft.codeSnippets = draft.codeSnippets.filterIndexed { i, _ -> i != index } },
                )
            }
        }
        draft.error?.let { Text(it, style = LokipsType.sans(12), color = colors.error) }
    }
}

@Composable
private fun DraftRemoveBadge(modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(
        modifier = modifier
            .padding(4.dp)
            .clip(RoundedCornerShape(50))
            .background(Color.Black.copy(alpha = 0.6f))
            .clickable { onClick() }
            .padding(4.dp),
    ) {
        Icon(Icons.Filled.Close, "Remove", tint = Color.White, modifier = Modifier.size(12.dp))
    }
}

/**
 * Renders a reply's content in the web's rich format: fenced code → monospace
 * blocks, image URLs → inline images, video URLs → tappable dark placeholders,
 * remaining prose → the usual hashtag/mention text. Unparseable content simply
 * renders as text ([ReplyContent.parse] is tolerant).
 */
@Composable
internal fun ReplyRichContent(
    content: String,
    onOpenHashtag: (String) -> Unit,
    onOpenProfile: (String) -> Unit,
    modifier: Modifier = Modifier,
    /** Body size — 14 in the reply list, 16 for a hero, 15 in the ancestor strip. */
    fontSize: Int = 14,
) {
    val colors = LokipsTheme.colors
    val context = LocalContext.current
    val parsed = remember(content) { ReplyContent.parse(content) }

    if (!parsed.hasAttachments) {
        HashtagText(content = content, modifier = modifier, fontSize = fontSize, onHashtag = onOpenHashtag, onMention = onOpenProfile)
        return
    }

    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (parsed.text.isNotBlank()) {
            HashtagText(content = parsed.text, fontSize = fontSize, onHashtag = onOpenHashtag, onMention = onOpenProfile)
        }
        parsed.codeSnippets.forEach { snippet ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(colors.hover)
                    .padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                if (snippet.language.isNotEmpty() && snippet.language != "text") {
                    Text(snippet.language.uppercase(), style = LokipsType.sans(10, FontWeight.SemiBold), color = colors.muted)
                }
                Row(Modifier.horizontalScroll(rememberScrollState())) {
                    Text(snippet.code, style = LokipsType.mono(12), color = colors.ink)
                }
            }
        }
        parsed.images.forEach { url ->
            AsyncImage(
                model = url,
                contentDescription = null,
                contentScale = ContentScale.FillWidth,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 280.dp)
                    .clip(RoundedCornerShape(10.dp)),
            )
        }
        parsed.videos.forEach { url ->
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 9f)
                    .clip(RoundedCornerShape(10.dp))
                    .background(Color.Black)
                    .clickable {
                        runCatching {
                            context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)))
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.PlayArrow, "Play video", tint = Color.White, modifier = Modifier.size(40.dp))
            }
        }
    }
}

// ── Thread-level states ──────────────────────────────────────────────────

@Composable
internal fun LoadMoreRepliesRow(isLoading: Boolean, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Box(Modifier.fillMaxWidth().padding(vertical = 12.dp), Alignment.Center) {
        if (isLoading) {
            CircularProgressIndicator(color = colors.blue, modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
        } else {
            Text(
                "Load more replies",
                style = LokipsType.sans(14, FontWeight.SemiBold),
                color = colors.ink,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(colors.hover)
                    .clickable { onClick() }
                    .padding(horizontal = 20.dp, vertical = 9.dp),
            )
        }
    }
}

