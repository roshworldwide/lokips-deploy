package com.lokips.android.ui.feature.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.PlayCircle
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Item 3, A3: tapping a profile avatar that carries a drop ring.
 *
 * With a ring there are two things the tap could mean, so it asks — the way
 * WhatsApp and Instagram do — instead of guessing. Without a ring the avatar
 * keeps doing exactly what it did before and this sheet never appears.
 *
 * [onChangePhoto] is non-null on your own profile only, and exists so that A3's
 * "nothing that works today is lost" holds: the avatar used to open the photo,
 * and changing it lives in Edit Profile, so that becomes a third row rather
 * than a new flow.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ProfileAvatarSheet(
    isSelf: Boolean,
    onViewDrop: () -> Unit,
    onViewPhoto: () -> Unit,
    onChangePhoto: (() -> Unit)?,
    onDismiss: () -> Unit,
) {
    val colors = LokipsTheme.colors
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(),
        containerColor = colors.background,
    ) {
        Column(Modifier.fillMaxWidth().padding(bottom = 16.dp)) {
            AvatarSheetRow(
                icon = Icons.Outlined.PlayCircle,
                label = if (isSelf) "View your drop" else "View drop",
                onClick = onViewDrop,
            )
            AvatarSheetRow(
                icon = Icons.Outlined.AccountCircle,
                label = "View profile picture",
                onClick = onViewPhoto,
            )
            onChangePhoto?.let {
                AvatarSheetRow(
                    icon = Icons.Outlined.PhotoCamera,
                    label = "Change profile picture",
                    onClick = it,
                )
            }
        }
    }
}

/** A3's row: a 36 dp tile in `field`, a blue outline icon, a 17 pt ink label. */
@Composable
private fun AvatarSheetRow(icon: ImageVector, label: String, onClick: () -> Unit) {
    val colors = LokipsTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            // 56 dp by A3, but `heightIn` not `height` so a large font size
            // grows the row instead of clipping the label.
            .heightIn(min = 56.dp)
            .clickable(role = Role.Button, onClickLabel = label, onClick = onClick)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Box(
            Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).background(colors.hover),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = colors.blue, modifier = Modifier.size(22.dp))
        }
        Text(label, style = LokipsType.sans(17, FontWeight.Normal), color = colors.ink)
    }
}
