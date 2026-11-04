package com.lokips.android.ui.feature.settings

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.lokips.android.data.model.ListPersonDto
import com.lokips.android.data.model.SubscriptionTier
import com.lokips.android.data.model.User
import com.lokips.android.data.repository.SettingsList
import com.lokips.android.data.repository.SettingsRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.ui.components.NameWithBadges
import com.lokips.android.ui.components.UserAvatar
import com.lokips.android.ui.theme.LokipsType
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Close friends and Hide your drops from (A6.10): a search field over the list, a
 * count, a Remove button per person, and Add people. Blocked and Muted keep
 * today's screens; Restricted has no screen because the server withholds it.
 *
 * Nobody is told they were added or removed, and nothing here shows them.
 * Each change reloads the settings document so the row's count on the Drops
 * page is right when you go back.
 */
@Composable
internal fun PeopleListPage(
    list: SettingsList,
    title: String,
    empty: String,
    env: RowEnv,
    lists: SettingsRepository,
    users: UserRepository,
    onBack: () -> Unit,
) {
    val c = settingsColors
    val scope = rememberCoroutineScope()
    var people by remember { mutableStateOf<List<ListPersonDto>>(emptyList()) }
    var cursor by remember { mutableStateOf<String?>(null) }
    var loaded by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    var filter by remember { mutableStateOf("") }
    var adding by remember { mutableStateOf(false) }

    fun load(reset: Boolean) {
        if (loading) return
        loading = true
        scope.launch {
            try {
                val page = lists.list(list, if (reset) null else cursor)
                people = if (reset) page.people else people + page.people
                cursor = page.cursor
                failed = false
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                failed = true
            }
            loaded = true
            loading = false
        }
    }
    LaunchedEffect(list) { load(reset = true) }

    fun remove(person: ListPersonDto) {
        scope.launch {
            try {
                lists.removeFromList(list, person.id)
                people = people.filterNot { it.id == person.id }
                env.store.load()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                env.store.showNotice("Couldn't save. Try again.")
            }
        }
    }

    BackHandler(enabled = adding) { adding = false }

    Column(Modifier.fillMaxSize()) {
        SettingsTopBar(title, onBack = { if (adding) adding = false else onBack() })
        if (adding) {
            AddPeoplePanel(
                existing = people.map { it.id }.toSet(),
                users = users,
                onDone = { ids ->
                    adding = false
                    scope.launch {
                        var failedAny = false
                        for (id in ids) {
                            try {
                                lists.addToList(list, id)
                            } catch (e: CancellationException) {
                                throw e
                            } catch (e: Throwable) {
                                failedAny = true
                            }
                        }
                        if (failedAny) env.store.showNotice("Couldn't save. Try again.")
                        env.store.load()
                        load(reset = true)
                    }
                },
            )
        } else {
            val shown = people.filter {
                filter.isBlank() ||
                    it.name.contains(filter.trim(), ignoreCase = true) ||
                    it.handle.contains(filter.trim(), ignoreCase = true)
            }
            SettingsSearchField(filter, { filter = it }, Modifier.padding(horizontal = 16.dp))
            Row(
                Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    if (shown.size == 1) "1 person" else "${shown.size} people",
                    modifier = Modifier.weight(1f),
                    style = LokipsType.sans(13),
                    color = c.textSecondary,
                )
                Box(
                    Modifier.heightIn(min = 44.dp).clickable(role = Role.Button) { adding = true }.padding(horizontal = 12.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("Add people", style = LokipsType.sans(15, FontWeight.SemiBold), color = c.accentText)
                }
            }
            when {
                failed && people.isEmpty() -> LoadError { load(reset = true) }
                loaded && people.isEmpty() ->
                    Text(
                        empty,
                        modifier = Modifier.fillMaxWidth().padding(32.dp),
                        style = LokipsType.sans(15),
                        color = c.textSecondary,
                        textAlign = TextAlign.Center,
                    )
                else -> Box(Modifier.weight(1f).padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp)) {
                    LazyColumn(Modifier.clip(GROUP_SHAPE).background(c.group)) {
                        items(shown, key = { it.id }) { person ->
                            PersonRow(
                                name = person.name,
                                handle = person.handle,
                                avatar = person.avatarUrl,
                                verified = person.isVerified,
                                tier = person.plan,
                            ) {
                                Box(
                                    Modifier
                                        .height(32.dp)
                                        .clip(CircleShape)
                                        .border(1.dp, c.divider, CircleShape)
                                        .clickable(role = Role.Button) { remove(person) }
                                        .padding(horizontal = 14.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text("Remove", style = LokipsType.sans(14, FontWeight.Medium), color = c.textPrimary)
                                }
                            }
                        }
                        if (cursor != null) {
                            item(key = "more") {
                                // Reaching the end of what is loaded asks for the next 50.
                                LaunchedEffect(cursor) { load(reset = false) }
                                Spacer(Modifier.height(1.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Avatar 40, name with its badges, handle, and whatever sits on the right. */
@Composable
private fun PersonRow(
    name: String,
    handle: String,
    avatar: String?,
    verified: Boolean,
    tier: SubscriptionTier,
    trailing: @Composable () -> Unit,
) {
    val c = settingsColors
    Row(
        Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        UserAvatar(name = name, imageUrl = avatar, size = 40.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            NameWithBadges(
                text = name,
                isVerified = verified,
                tier = tier,
                style = LokipsType.sans(16, FontWeight.Medium),
                color = c.textPrimary,
            )
            Text("@$handle", style = LokipsType.sans(14), color = c.textSecondary, maxLines = 1)
        }
        Spacer(Modifier.width(8.dp))
        trailing()
    }
}

/** Search people, tick any number, Done. Anyone already on the list is left out. */
@Composable
private fun AddPeoplePanel(existing: Set<String>, users: UserRepository, onDone: (List<String>) -> Unit) {
    val c = settingsColors
    var query by remember { mutableStateOf("") }
    var results by remember { mutableStateOf<List<User>>(emptyList()) }
    var picked by remember { mutableStateOf<List<String>>(emptyList()) }

    LaunchedEffect(query) {
        if (query.isBlank()) {
            results = emptyList()
            return@LaunchedEffect
        }
        delay(300)
        results = try {
            users.search(query.trim(), 20)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            emptyList()
        }
    }

    Column(Modifier.fillMaxSize()) {
        SettingsSearchField(query, { query = it }, Modifier.padding(horizontal = 16.dp))
        LazyColumn(Modifier.weight(1f).padding(top = 8.dp)) {
            items(results.filterNot { it.id in existing }, key = { it.id }) { user ->
                val on = user.id in picked
                Box(
                    Modifier.clickable(role = Role.Checkbox) {
                        picked = if (on) picked - user.id else picked + user.id
                    },
                ) {
                    PersonRow(
                        name = user.name,
                        handle = user.username,
                        avatar = user.avatar,
                        verified = user.isVerified,
                        tier = user.subscriptionTier,
                    ) {
                        Box(
                            Modifier
                                .size(24.dp)
                                .clip(CircleShape)
                                .background(if (on) c.accent else Color.Transparent)
                                .border(1.5.dp, if (on) c.accent else c.textSecondary, CircleShape),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (on) Icon(Icons.Filled.Check, "Selected", tint = Color.White, modifier = Modifier.size(16.dp))
                        }
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(16.dp), horizontalArrangement = Arrangement.End) {
            AccentCapsule("Done", height = 50.dp, minWidth = 120.dp, onClick = { onDone(picked) })
        }
    }
}
