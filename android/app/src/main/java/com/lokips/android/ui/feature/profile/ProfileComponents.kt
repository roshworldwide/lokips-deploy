package com.lokips.android.ui.feature.profile

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/** Avatar + name/@handle row used by Followers/Following + ProfileViews. */
@Composable
fun UserRow(
    name: String,
    username: String,
    avatar: String?,
    onClick: () -> Unit,
    trailing: @Composable (() -> Unit)? = null,
) {
    val colors = LokipsTheme.colors
    Column {
        Row(
            modifier = Modifier.fillMaxWidth().clickable { onClick() }.padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            UserAvatar(name, avatar, size = 44.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(name, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink, maxLines = 1)
                Text("@$username", style = LokipsType.sans(13), color = colors.muted, maxLines = 1)
            }
            trailing?.invoke()
        }
        HorizontalDivider(color = colors.border, modifier = Modifier.padding(start = 72.dp))
    }
}
