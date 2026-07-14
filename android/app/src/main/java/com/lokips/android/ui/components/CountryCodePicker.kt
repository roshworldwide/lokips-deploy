package com.lokips.android.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lokips.android.core.common.PhoneCountry
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

/**
 * Tap-to-open country dial-code picker — port of iOS `CountryCodePickerButton`.
 * Shows flag + dial code; opens a searchable bottom sheet.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CountryCodePickerButton(
    country: PhoneCountry,
    onSelect: (PhoneCountry) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    var open by remember { mutableStateOf(false) }

    Row(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(colors.hover)
            .border(1.dp, colors.border, RoundedCornerShape(12.dp))
            .clickable { open = true }
            .padding(horizontal = 14.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(text = country.flag, fontSize = 18.sp)
        Text(text = country.dialCode, style = LokipsType.sans(15, FontWeight.SemiBold), color = colors.ink)
        Icon(Icons.Filled.ArrowDropDown, contentDescription = null, tint = colors.muted)
    }

    if (open) {
        ModalBottomSheet(
            onDismissRequest = { open = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = colors.background,
        ) {
            CountryList(
                selected = country,
                onPick = { onSelect(it); open = false },
            )
        }
    }
}

@Composable
private fun CountryList(
    selected: PhoneCountry,
    onPick: (PhoneCountry) -> Unit,
) {
    val colors = LokipsTheme.colors
    var query by remember { mutableStateOf("") }
    val filtered = remember(query) {
        val q = query.trim().lowercase()
        if (q.isEmpty()) PhoneCountry.all
        else PhoneCountry.all.filter {
            it.name.lowercase().contains(q) || it.dialCode.contains(q) || it.code.lowercase().contains(q)
        }
    }

    LokipsTextField(
        value = query,
        onValueChange = { query = it },
        placeholder = "Search country",
        imeAction = ImeAction.Search,
        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
    )

    LazyColumn {
        items(filtered, key = { it.id }) { c ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onPick(c) }
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(text = c.flag, fontSize = 20.sp)
                Text(text = c.name, style = LokipsType.sans(16), color = colors.ink)
                Spacer(Modifier.weight(1f))
                Text(text = c.dialCode, style = LokipsType.sans(15, FontWeight.Medium), color = colors.muted)
                if (c.id == selected.id) {
                    Icon(Icons.Filled.Check, contentDescription = null, tint = colors.blue, modifier = Modifier.size(18.dp))
                }
            }
        }
    }
}
