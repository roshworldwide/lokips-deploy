package com.lokips.android.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

data class DrawerUser(val name: String, val avatar: String?)

val LocalDrawerUser = staticCompositionLocalOf<DrawerUser?> { null }

@Composable
fun DrawerAvatar(size: Dp = 30.dp, modifier: Modifier = Modifier) {
    val u = LocalDrawerUser.current
    UserAvatar(name = u?.name ?: "", imageUrl = u?.avatar, size = size, modifier = modifier)
}
