package com.lokips.android.ui.feature.settings

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.runtime.toMutableStateList
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.core.analytics.Analytics
import com.lokips.android.core.common.FeatureFlags
import com.lokips.android.core.common.LegalLinks
import com.lokips.android.core.navigation.SettingsRoute
import com.lokips.android.core.navigation.SettingsV2Route
import com.lokips.android.data.repository.SettingsList
import com.lokips.android.data.repository.SettingsRepository
import com.lokips.android.data.repository.UserRepository
import com.lokips.android.store.AuthPhase
import com.lokips.android.store.SessionManager
import com.lokips.android.store.SettingsBuild
import com.lokips.android.store.SettingsGroup
import com.lokips.android.store.SettingsPage
import com.lokips.android.store.SettingsRow
import com.lokips.android.store.SettingsRules
import com.lokips.android.store.SettingsSchema
import com.lokips.android.store.SettingsStore
import com.lokips.android.store.stringOrNull
import com.lokips.android.ui.theme.LokipsType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.JsonPrimitive
import javax.inject.Inject

/**
 * Where "Settings & Privacy" goes (B10): the new page, or today's when the flag
 * is off or the server has no settings endpoint yet. [page] opens a page
 * (`notifications`, `blocked`…); today's screen calls the same thing a section.
 */
fun settingsDestination(context: Context, page: String? = null): Any =
    if (FeatureFlags.isOn(context, FeatureFlags.Flag.SETTINGS_V2) && !SettingsStore.fallbackForSession) {
        SettingsV2Route(page = page)
    } else {
        SettingsRoute(section = page)
    }

/** The store is a singleton; the view-model is only how Hilt hands it to the screen. */
@HiltViewModel
class SettingsV2ViewModel @Inject constructor(
    val store: SettingsStore,
    sessionManager: SessionManager,
    val lists: SettingsRepository,
    val users: UserRepository,
) : ViewModel() {
    val phase: StateFlow<AuthPhase> = sessionManager.phase
}

/**
 * The stack entry an [openPage] name asks for.
 *
 * Most names are schema pages. The eight account screens are not — they are
 * sections of the two [HubPage]s, and pushing them as `page:` would render a
 * page the schema has never heard of, which is a blank screen rather than an
 * error. A caller that asks for "verification" means the section.
 */
private fun destinationFor(openPage: String): String = when (openPage) {
    "change_email", "two_step", "sessions", "identities", "data_export" -> "hub:security:$openPage"
    "plan", "verification", "account_status", "reports" -> "hub:status:$openPage"
    else -> "page:${SettingsBuild.MERGED[openPage] ?: openPage}"
}

/** The page stack survives rotation and process death as a list of destination strings. */
private val StackSaver = listSaver<SnapshotStateList<String>, String>(
    save = { it.toList() },
    restore = { it.toMutableStateList() },
)

/**
 * Settings & Privacy (handoff item 1, `settings_v2`): one grouped list with
 * search, drawn from `lokips-settings-schema.json`, replacing the tab bar.
 *
 * **Few screens, few taps.** The design had a page for each of Privacy, Drops,
 * Messages, Mentions, Posts, Blocked, AI, Media, Display and Accessibility, and a
 * page for each account screen. Here a page hosts the ones that belong with it as
 * sections ([SettingsBuild.MERGED]), a choice is a bottom sheet that closes on the
 * tap, the account flows are dialogs, and the rest of the account screens are two
 * pages ([HubPage]). Everything reads the one [SettingsStore], and the pages are
 * strings on a saveable [stack] ("root", "page:privacy", "hub:security:two_step",
 * "manage:blocked", "list:close_friends", "checkup:2") inside the one route — so
 * there is no page the store can fail to reach (START_HERE §4.1), and Back walks
 * the stack before it leaves Settings.
 */
@Composable
fun SettingsV2Screen(
    openPage: String?,
    onBack: () -> Unit,
    onFallback: () -> Unit,
    onSignOut: () -> Unit,
    /** Opens Help & support; [contact] scrolls it to writing to the team, [bug] preselects "Report a Bug". */
    onOpenHelp: (contact: Boolean, bug: Boolean) -> Unit,
    onOpenPremium: () -> Unit,
    vm: SettingsV2ViewModel = hiltViewModel(),
) {
    val store = vm.store
    val colors = settingsColors
    val context = LocalContext.current
    val uriHandler = LocalUriHandler.current
    val focus = LocalFocusManager.current
    val statusBar = WindowInsets.statusBars
    val navBar = WindowInsets.navigationBars
    val phase by vm.phase.collectAsStateWithLifecycle()
    val user = (phase as? AuthPhase.SignedIn)?.user

    val stack = rememberSaveable(saver = StackSaver) {
        mutableStateListOf("root").also {
            if (openPage != null) it.add(destinationFor(openPage))
        }
    }
    var query by rememberSaveable { mutableStateOf("") }
    var highlight by remember { mutableStateOf<String?>(null) }
    /** The choice row whose options are showing in the bottom sheet. */
    var choiceId by remember { mutableStateOf<String?>(null) }
    /** An account flow running as a dialog: "name", "phone", "password", "forgot", "deactivate", "delete". */
    var accountFlow by remember { mutableStateOf<String?>(null) }
    val rootList = rememberLazyListState()

    LaunchedEffect(Unit) {
        store.load()
        // D1. A page asked for by name came from a link or a deep link; otherwise it was the drawer.
        Analytics.track("settings_opened", "source" to if (openPage != null) "deep_link" else "side_menu")
    }
    /** How the Privacy Checkup was started, for `privacy_checkup_completed`. */
    var checkupFrom by remember { mutableStateOf("card") }
    LaunchedEffect(store.fallback) { if (store.fallback) onFallback() }
    LaunchedEffect(highlight) {
        if (highlight != null) {
            delay(2_500)
            highlight = null
        }
    }

    fun push(dest: String) {
        stack.add(dest)
    }
    fun pop() {
        if (stack.size > 1) stack.removeAt(stack.lastIndex) else onBack()
    }
    BackHandler(enabled = stack.size > 1) { pop() }
    /** D1 `settings_search_used`: the field cleared after typing. Never the text itself. */
    fun clearQuery() {
        if (query.isNotBlank()) {
            Analytics.track("settings_search_used", "query_length" to query.trim().length, "results" to store.rules.search(query).size, "opened_row" to null)
        }
        query = ""
    }
    BackHandler(enabled = stack.size == 1 && query.isNotEmpty()) { clearQuery() }

    val env = RowEnv(
        store = store,
        rules = store.rules,
        user = user,
        onOpenPage = { push("page:$it") },
        onOpenChoice = { choiceId = it },
        onOpenScreen = { screen ->
            when (screen) {
                "checkup" -> {
                    checkupFrom = "row"
                    Analytics.track("privacy_checkup_started", "from" to "row")
                    push("checkup:1")
                }
                "list_close_friends" -> push("list:close_friends")
                "list_drops_hidden" -> push("list:drops_hidden")
                "edit_display_name" -> accountFlow = "name"
                "phone" -> {
                    if (user?.phoneVerified == true) store.showNotice("Your phone number is verified.") else accountFlow = "phone"
                }
                "change_password" -> accountFlow = "password"
                "deactivate", "delete" -> accountFlow = screen
                "list_blocked", "list_muted" -> push("manage:blocked")
                "muted_words", "interests" -> push("manage:$screen")
                "storage", "licences", "grievance", "view_as", "passkeys" -> push("screen:$screen")
                "change_email", "two_step", "sessions", "identities", "data_export" -> push("hub:security:$screen")
                "plan", "verification", "account_status", "reports" -> push("hub:status:$screen")
                "contact_support" -> onOpenHelp(true, false)
                "report_problem" -> onOpenHelp(true, true)
                else -> Unit
            }
        },
        onOpenUrl = { name ->
            when (name) {
                "help_centre" -> onOpenHelp(false, false)
                "terms" -> uriHandler.openUri(LegalLinks.TERMS)
                "privacy_policy" -> uriHandler.openUri(LegalLinks.PRIVACY)
                "community_guidelines" -> uriHandler.openUri(LegalLinks.GUIDELINES)
                else -> Unit
            }
        },
        onAction = { if (it == "open_os_notification_settings") openPhoneNotificationSettings(context) },
        onStartCheckup = {
            checkupFrom = "card"
            Analytics.track("privacy_checkup_started", "from" to "card")
            push("checkup:1")
        },
    )

    val top = stack.last()
    LaunchedEffect(top) { Analytics.track("settings_page_viewed", "page" to analyticsPage(top)) }
    // The rows save through the store; it says whether a change came from the checkup or a page (D1).
    SideEffect { store.origin = if (top.startsWith("checkup:")) "checkup" else "page" }
    Box(
        Modifier.fillMaxSize().drawBehind {
            // The NavHost pads for the system bars and paints them white or black;
            // the page colour runs under them too, as in the design.
            val above = statusBar.getTop(this).toFloat()
            val below = navBar.getBottom(this).toFloat()
            drawRect(colors.page, topLeft = Offset(0f, -above), size = Size(size.width, size.height + above + below))
        },
    ) {
        when {
            top == "root" -> RootPage(
                env = env,
                query = query,
                onQuery = {
                    if (it.isEmpty()) {
                        clearQuery()
                    } else {
                        query = it
                    }
                },
                listState = rootList,
                highlight = highlight,
                onOpenResult = { entry ->
                    focus.clearFocus()
                    highlight = entry.row.id
                    Analytics.track(
                        "settings_search_used",
                        "query_length" to query.trim().length,
                        "results" to store.rules.search(query).size,
                        "opened_row" to entry.row.id,
                    )
                    if (entry.pageId == "root") query = "" else push("page:${entry.pageId}")
                },
                onBack = { pop() },
                onRetry = { store.load() },
            )
            top.startsWith("page:") ->
                store.schema.page(top.removePrefix("page:"))?.let { PageView(it, env, highlight) { pop() } }
            top.startsWith("manage:") -> ManagePage(kind = top.removePrefix("manage:"), onBack = { pop() })
            top.startsWith("hub:") -> {
                val parts = top.removePrefix("hub:").split(":")
                HubPage(
                    hub = parts[0],
                    anchor = parts.getOrNull(1),
                    env = env,
                    onBack = { pop() },
                    onOpenPremium = onOpenPremium,
                )
            }
            top.startsWith("list:") -> {
                val kind = top.removePrefix("list:")
                val list = SettingsList.values().firstOrNull { it.wire == kind }
                if (list != null) {
                    PeopleListPage(
                        list = list,
                        title = store.schema.row(kind)?.title.orEmpty(),
                        empty = if (list == SettingsList.CLOSE_FRIENDS) {
                            "Add people to share drops with only them."
                        } else {
                            "People you add here won't see your drops."
                        },
                        env = env,
                        lists = vm.lists,
                        users = vm.users,
                        onBack = { pop() },
                    )
                }
            }
            top.startsWith("screen:") -> when (top.removePrefix("screen:")) {
                "storage" -> StoragePage(onBack = { pop() })
                "licences" -> LicencesPage(onBack = { pop() })
                "grievance" -> GrievancePage(onBack = { pop() })
                "view_as" -> ViewAsPage(onBack = { pop() })
                "passkeys" -> PasskeysPage(onBack = { pop() })
            }
            top.startsWith("checkup:") -> PrivacyCheckup(
                step = top.removePrefix("checkup:").toIntOrNull() ?: 1,
                env = env,
                onStep = { stack[stack.lastIndex] = "checkup:$it" },
                onClose = { pop() },
                onDone = {
                    Analytics.track("privacy_checkup_completed", "from" to checkupFrom)
                    while (stack.size > 1) stack.removeAt(stack.lastIndex)
                },
            )
        }
        NoticePill(store.notice, Modifier.align(Alignment.BottomCenter))
    }

    choiceId?.let { id -> store.schema.row(id)?.let { row -> ChoiceSheet(row, env) { choiceId = null } } }
    accountFlow?.let { flow -> AccountFlows(flow = flow, onFlow = { accountFlow = it }, onSignOut = onSignOut) }
}

/** A stack entry as the schema names it, for `settings_page_viewed` (D1): "drops", "screen:sessions". */
private fun analyticsPage(dest: String): String = when {
    dest.startsWith("page:") -> dest.removePrefix("page:")
    dest.startsWith("screen:") -> dest
    dest.startsWith("hub:") -> dest.removePrefix("hub:").split(":").let { p -> p.getOrNull(1)?.let { "screen:$it" } ?: "hub:${p[0]}" }
    dest.startsWith("manage:") -> "screen:" + dest.removePrefix("manage:").let { if (it == "blocked") "list_blocked" else it }
    dest.startsWith("list:") -> "screen:list_" + dest.removePrefix("list:")
    dest.startsWith("checkup:") -> "screen:checkup"
    else -> dest
}

// ── Pages ───────────────────────────────────────────────────────────────────

@Composable
private fun RootPage(
    env: RowEnv,
    query: String,
    onQuery: (String) -> Unit,
    listState: LazyListState,
    highlight: String?,
    onOpenResult: (SettingsRules.Entry) -> Unit,
    onBack: () -> Unit,
    onRetry: () -> Unit,
) {
    val store = env.store
    val root = store.schema.page("root")
    val groups = root?.groups.orEmpty().filter { env.rules.visibleRows(it).isNotEmpty() }

    // A search result on the root page itself (Help Centre, Version…) scrolls to
    // and flashes the row in place, rather than opening a page (B6).
    LaunchedEffect(highlight, query) {
        if (highlight != null && query.isEmpty()) {
            val index = groups.indexOfFirst { g -> g.rows.any { it.id == highlight } }
            if (index >= 0) listState.animateScrollToItem(index)
        }
    }

    Column(Modifier.fillMaxSize()) {
        SettingsTopBar(root?.title ?: "Settings & Privacy", onBack)
        SettingsSearchField(query, onQuery, Modifier.padding(horizontal = 16.dp))
        OfflineBanner(store.offline)
        // Nothing is known until the first answer: the profile card is always
        // drawable, so it is `supported` that says whether the rest is still coming.
        val waiting = store.supported.isEmpty()
        when {
            query.isNotBlank() -> SearchResults(query, env, onOpenResult)
            waiting && store.loadState == SettingsStore.Load.FAILED -> LoadError(onRetry)
            else -> LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 32.dp),
            ) {
                items(groups) { SettingsGroupView(it, env, highlight) }
                if (waiting) item { Placeholders() }
            }
        }
    }
}

/** One item of a page's list: a hosted page's title, the line under it, or one of its groups. */
private class Block(val title: String? = null, val group: SettingsGroup? = null, val intro: String? = null)

/**
 * A schema page: its intro, then its own groups, then each hosted page under its
 * title ([SettingsRules.sections]) — Privacy is one scroll, not seven screens (B5.3).
 */
@Composable
private fun PageView(page: SettingsPage, env: RowEnv, highlight: String?, onBack: () -> Unit) {
    val blocks = env.rules.sections(page).flatMap { s ->
        listOfNotNull(s.title?.let { Block(title = it) }, s.intro?.let { Block(intro = it) }) +
            s.groups.map { Block(group = it) }
    }
    val listState = rememberLazyListState()
    val introItems = if (page.intro != null) 1 else 0
    LaunchedEffect(highlight) {
        val index = blocks.indexOfFirst { b -> b.group?.rows?.any { it.id == highlight } == true }
        if (highlight != null && index >= 0) listState.animateScrollToItem(index + introItems)
    }
    Column(Modifier.fillMaxSize()) {
        SettingsTopBar(page.title, onBack)
        OfflineBanner(env.store.offline)
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 32.dp),
        ) {
            page.intro?.let { text ->
                item {
                    Text(
                        text,
                        modifier = Modifier.padding(start = 4.dp, top = 8.dp),
                        style = LokipsType.sans(15),
                        color = settingsColors.textSecondary,
                    )
                }
            }
            items(blocks) { b ->
                when {
                    b.title != null -> SectionTitle(b.title)
                    b.intro != null -> Text(
                        b.intro,
                        modifier = Modifier.padding(start = 4.dp, top = 8.dp),
                        style = LokipsType.sans(15),
                        color = settingsColors.textSecondary,
                    )
                    else -> b.group?.let { SettingsGroupView(it, env, highlight) }
                }
            }
        }
    }
}

/**
 * A choice row's options as a bottom sheet: one tap to pick, and it closes. The
 * page you were on stays under it, so changing "Who can message you" is two taps
 * and no navigation (the design opened a page and left you on it).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChoiceSheet(row: SettingsRow, env: RowEnv, onDismiss: () -> Unit) {
    val c = settingsColors
    val store = env.store
    val key = row.key ?: return
    val options = env.rules.visibleOptions(row)
    val current = store.str(key) ?: row.defaultValue.stringOrNull
    val editable = store.canEdit(key)
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = c.group) {
        Column(Modifier.fillMaxWidth().padding(bottom = 16.dp)) {
            Text(
                row.title.orEmpty(),
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                style = LokipsType.sans(17, FontWeight.SemiBold),
                color = c.textPrimary,
            )
            options.forEach { option ->
                OptionRow(option, selected = option.value == current, enabled = editable) {
                    store.set(key, JsonPrimitive(option.value))
                    onDismiss()
                }
            }
            row.choiceFooter?.takeIf { it.isNotBlank() }?.let {
                Text(
                    it,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                    style = LokipsType.sans(13),
                    color = c.textSecondary,
                )
            }
        }
    }
}

@Composable
internal fun OptionRow(option: SettingsRow.Option, selected: Boolean, enabled: Boolean, onClick: () -> Unit) {
    val c = settingsColors
    Row(
        Modifier
            .fillMaxWidth()
            .alpha(if (enabled) 1f else 0.4f)
            .selectable(selected = selected, enabled = enabled, role = Role.RadioButton, onClick = onClick)
            .heightIn(min = 52.dp)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(option.label, style = LokipsType.sans(16), color = c.textPrimary)
            option.detail?.let {
                Text(it, style = LokipsType.sans(14), color = c.textSecondary, modifier = Modifier.padding(top = 2.dp))
            }
        }
        if (selected) Icon(Icons.Filled.Check, "Selected", tint = c.accent, modifier = Modifier.size(20.dp))
    }
}

// ── Search results (A4) ─────────────────────────────────────────────────────

@Composable
private fun SearchResults(query: String, env: RowEnv, onOpen: (SettingsRules.Entry) -> Unit) {
    val c = settingsColors
    val results = remember(query, env.store.supported) { env.rules.search(query) }
    if (results.isEmpty()) {
        Column(
            Modifier.fillMaxSize().padding(32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Text(
                "No settings match \"${query.trim()}\".",
                style = LokipsType.sans(16),
                color = c.textPrimary,
                textAlign = TextAlign.Center,
            )
            Text(
                "Try another word.",
                modifier = Modifier.padding(top = 4.dp),
                style = LokipsType.sans(14),
                color = c.textSecondary,
                textAlign = TextAlign.Center,
            )
        }
        return
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 32.dp),
    ) {
        item {
            GroupCard {
                results.forEachIndexed { i, entry ->
                    if (i > 0) RowDivider(52.dp)
                    ResultRow(entry, env) { onOpen(entry) }
                }
            }
        }
    }
}

/** Icon, title, where it lives; a choice row also shows its value. Opening never toggles. */
@Composable
private fun ResultRow(entry: SettingsRules.Entry, env: RowEnv, onClick: () -> Unit) {
    val c = settingsColors
    val row = entry.row
    val icon = settingsIcon(row.icon ?: pageIcon(env.store.schema, entry.pageId))
    val value = if (row.kind == SettingsRow.Kind.CHOICE) rightValue(row, env) else null
    Row(
        Modifier.fillMaxWidth().pressable(onClick = onClick).heightIn(min = 52.dp).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, null, tint = c.icon, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(14.dp))
        }
        Column(Modifier.weight(1f).padding(vertical = 10.dp)) {
            Text(row.title.orEmpty(), style = LokipsType.sans(16), color = c.textPrimary)
            if (entry.breadcrumb.isNotBlank()) {
                Text(entry.breadcrumb, style = LokipsType.sans(13), color = c.textSecondary)
            }
        }
        if (value != null) {
            Text(value, modifier = Modifier.padding(start = 12.dp), style = LokipsType.sans(15), color = c.textSecondary, maxLines = 1)
        }
    }
}

/** A sub-page row borrows the icon of the root row that opens its page. */
private fun pageIcon(schema: SettingsSchema, pageId: String): String? =
    schema.page("root")?.groups?.flatMap { it.rows }?.firstOrNull { it.linkedPageId == pageId }?.icon

// ── States ──────────────────────────────────────────────────────────────────

@Composable
internal fun LoadError(onRetry: () -> Unit) {
    Column(
        Modifier.fillMaxSize().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text("Couldn't load your settings.", style = LokipsType.sans(16), color = settingsColors.textPrimary)
        Spacer(Modifier.height(16.dp))
        AccentCapsule("Try again", height = 44.dp, onClick = onRetry)
    }
}

/** Grey rows while the first answer is on its way and nothing is cached (A3.4). */
@Composable
private fun Placeholders() {
    val c = settingsColors
    Column(Modifier.fillMaxWidth().padding(top = 16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        repeat(3) {
            GroupCard {
                repeat(3) { i ->
                    if (i > 0) RowDivider(16.dp)
                    Box(
                        Modifier.padding(16.dp).height(18.dp).width(140.dp)
                            .clip(RoundedCornerShape(4.dp)).background(c.divider),
                    )
                }
            }
        }
    }
}

/** "Couldn't save. Try again." for three seconds, announced to screen readers (A3.4). */
@Composable
private fun NoticePill(text: String?, modifier: Modifier = Modifier) {
    if (text == null) return
    val c = settingsColors
    Box(
        modifier
            .padding(bottom = 24.dp)
            .semantics { liveRegion = LiveRegionMode.Polite }
            .clip(RoundedCornerShape(24.dp))
            .background(c.textPrimary)
            .padding(horizontal = 20.dp, vertical = 12.dp),
    ) {
        Text(text, style = LokipsType.sans(14, FontWeight.Medium), color = c.page)
    }
}

/** The system's own notification settings for Lokips — the one thing the app cannot switch itself. */
private fun openPhoneNotificationSettings(context: Context) {
    val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
    } else {
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
    }
    runCatching { context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
}
