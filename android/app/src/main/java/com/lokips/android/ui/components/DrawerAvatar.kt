package com.lokips.android.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** The signed-in user's identity, used to render the top-bar drawer avatar. */
data class DrawerUser(val name: String, val avatar: String?)

/**
 * Provided once at MainScaffold so any screen's top bar can show the current
 * user's profile picture as the left-top navigation button, without threading
 * the user through every screen's parameters. Null when signed out.
 */
val LocalDrawerUser = staticCompositionLocalOf<DrawerUser?> { null }

/**
 * The user's profile picture used as the left-top "open navigation" button
 * (replaces the old hamburger icon). Reads the current user from
 * [LocalDrawerUser]; the caller wires the tap — either via an enclosing
 * IconButton or a `.clickable { … }` on [modifier].
 */
@Composable
fun DrawerAvatar(size: Dp = 30.dp, modifier: Modifier = Modifier) {
    val u = LocalDrawerUser.current
    UserAvatar(name = u?.name ?: "", imageUrl = u?.avatar, size = size, modifier = modifier)
}
