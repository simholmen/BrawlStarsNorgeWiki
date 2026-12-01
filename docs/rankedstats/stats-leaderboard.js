  // =========================================================================================
  // === PLAYER PICKER ===
  // =========================================================================================

  async function loadPlayers() {
    const select = document.getElementById("player-select");
    const listStatus = document.getElementById("player-list-status");

    const [playersResult, profilesResult] = await Promise.all([
      sb.from("players").select("tag,name,icon_id").eq("is_tracked", true).order("name"),
      // Mini accounts (migration 017). If this fails, every tracked tag just shows as its own
      // player, as before.
      sb.from("ranked_profiles").select("tag,name,main_tag").eq("active", true).not("main_tag", "is", null).order("name"),
    ]);
    const error = playersResult.error;

    STATE.minisByMain = new Map();
    STATE.mainByMiniTag = new Map();
    (profilesResult.data || []).forEach(function (mini) {
      if (!STATE.minisByMain.has(mini.main_tag)) STATE.minisByMain.set(mini.main_tag, []);
      STATE.minisByMain.get(mini.main_tag).push({ tag: mini.tag, name: mini.name });
      STATE.mainByMiniTag.set(mini.tag, mini.main_tag);
    });
    // Minis aren't players of their own (not in the picker, not on the leaderboard).
    const data = playersResult.data
      ? playersResult.data.filter(function (p) { return !STATE.mainByMiniTag.has(p.tag); })
      : null;

    clearElement(select);

    if (error) {
      listStatus.style.display = "block";
      listStatus.className = "status error";
      listStatus.textContent = LABELS.errorLoadingPlayers + error.message;
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = LABELS.failedToLoadPlayers;
      select.appendChild(placeholder);
      return [];
    }

    if (!data || data.length === 0) {
      listStatus.style.display = "block";
      listStatus.className = "status empty";
      listStatus.textContent = LABELS.noTrackedPlayers;
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = LABELS.noTrackedPlayersOption;
      select.appendChild(placeholder);
      return [];
    }

    listStatus.style.display = "none";

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = LABELS.choosePlayer;
    select.appendChild(placeholder);

    data.forEach(function (player) {
      const option = document.createElement("option");
      option.value = player.tag;
      option.textContent = player.name || player.tag;
      select.appendChild(option);
    });

    return data;
  }

  // === PostgREST caps any single response at its server-configured max-rows (1000 on this
  // === project) regardless of a client-side `.limit()` — confirmed by an unfiltered
  // === v_player_set_rows request coming back `Content-Range: 0-999/*` against an actual table
  // === size of 3942. `fetchAllRows` pages through with `.range()` until a page comes back short
  // === of `pageSize`, so callers get the true full result set. Used here for the two bulk
  // === roster-wide queries below, by loadPlayerData's 4 per-player queries (stats-state.js — a
  // === single heavily-played tracked player's own rows can exceed 1000 too, e.g. 1652
  // === v_player_teammate_rows for one real player), and anywhere else a result set isn't
  // === guaranteed small. ===
  // === Speed: the first page is fetched alone (most per-player queries fit in it), and only if
  // === it comes back full are the following pages requested PARALLEL_PAGES at a time, instead of
  // === one round trip per page. A page past the end just comes back empty, and pages are joined
  // === in order, so the result is the same as fetching them one by one. ===
  const PARALLEL_PAGES = 4;

  async function fetchAllRows(buildQuery) {
    const pageSize = 1000;
    function fetchPage(pageIndex) {
      const from = pageIndex * pageSize;
      return buildQuery().range(from, from + pageSize - 1);
    }

    const first = await fetchPage(0);
    if (first.error) {
      return { data: null, error: first.error };
    }
    let allRows = first.data || [];
    if (allRows.length < pageSize) {
      return { data: allRows, error: null };
    }

    for (let nextPage = 1; ; nextPage += PARALLEL_PAGES) {
      const batch = [];
      for (let i = 0; i < PARALLEL_PAGES; i++) {
        batch.push(fetchPage(nextPage + i));
      }
      const results = await Promise.all(batch);
      for (const result of results) {
        if (result.error) {
          return { data: null, error: result.error };
        }
        const rows = result.data || [];
        allRows = allRows.concat(rows);
        if (rows.length < pageSize) {
          return { data: allRows, error: null };
        }
      }
    }
  }

  // === Cheap lookup for "whichever ranked_season_id is current right now" — a single indexed row
  // === (ranked_sets_ranked_season_id_idx, migrations/010_ranked_season_id.sql), not a scan, so
  // === this stays fast no matter how much history the table accumulates. Queries `ranked_sets`
  // === directly rather than the `v_player_set_rows` view: same column, one join fewer, and anon
  // === already has a direct select grant on it (001_init.sql). Returns null if no set has a
  // === season id yet (matches currentSeasonStartDate's own null-means-"All time" convention). ===
  // Started by stats-init.js alongside the roster fetch, so loadLeaderboardData doesn't wait for
  // it as a separate round trip afterwards.
  let currentSeasonIdPromise = null;
  function currentSeasonId() {
    if (!currentSeasonIdPromise) {
      currentSeasonIdPromise = fetchCurrentSeasonId();
    }
    return currentSeasonIdPromise;
  }

  async function fetchCurrentSeasonId() {
    const { data, error } = await sb
      .from("ranked_sets")
      .select("ranked_season_id")
      .not("ranked_season_id", "is", null)
      .order("ranked_season_id", { ascending: false })
      .limit(1);
    if (error || !data || data.length === 0) {
      return null;
    }
    const seasonId = data[0].ranked_season_id;

    // Latest set stamped with any EARLIER season. A set's season is stamped when it's ingested, so
    // a late-ingested old-season set can carry the new id, but never the other way round: every
    // set stamped with an earlier season really was played before the current one began. That
    // makes this a hard floor for the current season's start (see currentSeasonStartDate). Fetched
    // here because the first load only pulls current-season rows, so the client can't see it.
    const prev = await sb
      .from("ranked_sets")
      .select("started_at")
      .lt("ranked_season_id", seasonId)
      .order("started_at", { ascending: false })
      .limit(1);
    STATE.previousSeasonLastStart =
      !prev.error && prev.data && prev.data.length > 0 ? new Date(prev.data[0].started_at) : null;

    return seasonId;
  }

  // === Builds the same pair of bulk queries loadLeaderboardData/loadFullHistory both need,
  // === differing only in whether they're scoped to one season — see loadLeaderboardData's own
  // === comment for why each needs fetchAllRows + a deterministic order, unchanged here. ===
  function buildBulkSetRowQueries(trackedTags, seasonId) {
    return [
      fetchAllRows(function () {
        let query = sb
          .from("v_player_set_rows")
          .select("*")
          .in("player_tag", trackedTags);
        if (seasonId !== null) {
          query = query.eq("ranked_season_id", seasonId);
        }
        return query.order("set_id", { ascending: true }).order("player_tag", { ascending: true });
      }),
      fetchAllRows(function () {
        let query = sb
          .from("v_player_set_rows")
          .select("set_id,player_tag,ended_at,brawler_id,brawler_name,result,team_index");
        if (seasonId !== null) {
          query = query.eq("ranked_season_id", seasonId);
        }
        return query.order("set_id", { ascending: true }).order("player_tag", { ascending: true });
      }),
    ];
  }

  // === Shared skeleton render for the "no player selected" section containers — used both for the
  // === pre-first-load placeholder (stats-init.js, before loadLeaderboardData's first fetch
  // === resolves) and by renderAll's hydration-wait branch (stats-state.js) while
  // === ensureFullHistoryLoaded is upgrading season-scoped data to full history, after the user
  // === picks a period other than "This season". Never touches section `display` itself — the
  // === init-time caller sets that once, and renderAll's own setMainSectionsVisible already
  // === handles it on every render. ===
  function renderBrowsingSkeletons() {
    renderSkeletonTable(
      document.getElementById("leaderboard-content"),
      [LABELS.leaderboardRankColumn, LABELS.playerLabel, LABELS.tableSets, LABELS.tableWins, LABELS.tableLosses, LABELS.tableDraws, LABELS.tableTrend, LABELS.tableWinrate],
      1,
      15
    );
    renderSkeletonTable(
      document.getElementById("global-map-content"),
      [LABELS.tableMap, LABELS.tableSets, LABELS.tableWins, LABELS.tableLosses, LABELS.tableDraws, LABELS.tableTrend, LABELS.tableWinrate],
      0,
      6
    );
    renderSkeletonTable(
      document.getElementById("global-brawler-content"),
      [LABELS.tableBrawler, LABELS.tableSets, LABELS.tableWins, LABELS.tableLosses, LABELS.tableDraws, LABELS.tableTrend, LABELS.tableWinrate],
      0,
      6
    );
    renderSkeletonRecentList(document.getElementById("combined-recent-content"), 6, true);
  }

  // === Bulk fetch across every tracked player for the leaderboard (no player selected) view.
  // === Called once at init, after loadPlayers() resolves the roster it depends on.
  // ===
  // === Scoped to the CURRENT season only (via fetchCurrentSeasonId) rather than every row this
  // === roster has ever played — the default view (Felles leaderboard, "Denne sesongen") only
  // === ever needs that much, and scoping the fetch down to it keeps first paint fast and roughly
  // === constant-time as more seasons of history pile up, instead of the fetch (and the page's
  // === first-load time) growing forever. Any OTHER period needs the full history, lazily fetched
  // === on demand by ensureFullHistoryLoaded below the first time the user actually asks for one
  // === (renderPeriodChips' click handler, stats-sidebar-filters.js) — most sessions never leave
  // === "Denne sesongen" at all, so this also means most sessions never pay for that fetch. ===
  async function loadLeaderboardData(trackedPlayers) {
    STATE.rosterByTag = new Map(
      trackedPlayers.map(function (p) { return [p.tag, p.name || p.tag]; })
    );
    STATE.rosterIconByTag = new Map(
      trackedPlayers.map(function (p) { return [p.tag, p.icon_id || null]; })
    );

    const trackedTags = trackedPlayers.map(function (p) { return p.tag; });
    if (trackedTags.length === 0) {
      STATE.allSetRows = [];
      STATE.allParticipantRows = [];
      STATE.currentSeasonId = null;
      STATE.fullHistoryLoaded = true;
      renderAll();
      return;
    }

    // v_player_set_rows (007_redesign_views.sql) carries no player_tag filter of its own — every
    // row is one (player, completed set) participation, tracked or not, so the SAME view fetched
    // a second time with no `.in("player_tag", ...)` restriction returns every participant of
    // every set our tracked roster played: teammates and opponents included, not just our own
    // picks. Only the columns the map-expansion breakdown (buildMapExpandBrawlerRows, stats-
    // tables.js) and the brawler-matchup breakdown (buildBrawlerExpandOpponentRows, same file —
    // team_index is what lets it tell "same team" from "opposing team" within a set) actually
    // aggregate by are selected. This one goes through fetchAllRows (not a plain request) since it
    // is well over the server's 1000-row page cap (~3900+ rows, one per set PARTICIPANT rather
    // than per tracked player). `.order("set_id").order("player_tag")` is REQUIRED, not cosmetic —
    // (set_id, player_tag) is set_participants' own primary key (001_init.sql), so it's a fully
    // deterministic sort with no ties. Without it, Postgres has no guaranteed row order for a
    // paginated `.range()` query, so two separate requests against the same table can (and, when
    // verified directly against this project, did — confirmed via two unordered fetches sharing
    // ~276 duplicate rows) return different orderings, silently dropping some sets' rows out of
    // every page entirely while duplicating others.
    //
    // setRowsResult ALSO needs fetchAllRows, not a plain request — it was left as one under the
    // assumption that `.in("player_tag", trackedTags)` (one row per TRACKED player participation,
    // not every participant) would stay comfortably under the 1000-row cap, but with 17 tracked
    // players that's already 1192 rows (confirmed directly against this project via
    // `Content-Range: 0-0/1192`). The plain fetch silently truncated at row 1000 with no
    // deterministic order, which is exactly why the Felles leaderboard undercounted individual
    // players' sets (e.g. showing 240 for a player whose own page — a single-player `.eq()` query,
    // nowhere near the cap — correctly shows 299).
    const seasonId = await currentSeasonId();
    const [setRowsResult, participantRowsResult] = await Promise.all(
      buildBulkSetRowQueries(trackedTags, seasonId)
    );

    if (setRowsResult.error || participantRowsResult.error) {
      STATE.allSetRows = [];
      STATE.allParticipantRows = [];
      STATE.leaderboardLoadError = (setRowsResult.error || participantRowsResult.error).message;
      renderAll();
      return;
    }

    STATE.allSetRows = setRowsResult.data || [];
    STATE.allParticipantRows = participantRowsResult.data || [];
    STATE.currentSeasonId = seasonId;
    // seasonId === null means no set has a season id yet at all (a brand new install) — in that
    // case the query above was already unscoped, so there's nothing further a "full" fetch would
    // add, and no reason to ever trigger ensureFullHistoryLoaded's extra round trip.
    STATE.fullHistoryLoaded = seasonId === null;
    STATE.leaderboardLoadError = null;
    renderAll();
  }

  // === Upgrades STATE.allSetRows/allParticipantRows from "current season only" to "every row
  // === this roster has ever played" — the same two queries loadLeaderboardData already ran, just
  // === without the season scoping. Only reachable through ensureFullHistoryLoaded just below,
  // === which is what makes it safe to call more than once (STATE.fullHistoryLoaded short-
  // === circuits every call after the first) and safe to call concurrently (fullHistoryLoadPromise
  // === below makes two simultaneous callers share one in-flight fetch instead of racing). ===
  async function loadFullHistory() {
    const trackedTags = Array.from(STATE.rosterByTag.keys());
    if (trackedTags.length === 0) {
      STATE.fullHistoryLoaded = true;
      return;
    }

    const [setRowsResult, participantRowsResult] = await Promise.all(
      buildBulkSetRowQueries(trackedTags, null)
    );

    if (setRowsResult.error || participantRowsResult.error) {
      STATE.leaderboardLoadError = (setRowsResult.error || participantRowsResult.error).message;
      renderAll();
      return;
    }

    STATE.allSetRows = setRowsResult.data || [];
    STATE.allParticipantRows = participantRowsResult.data || [];
    STATE.leaderboardLoadError = null;
    STATE.fullHistoryLoaded = true;
    renderAll();
  }

  // === Lazily triggers loadFullHistory the first time it's actually needed — called from
  // === renderPeriodChips' click handler (stats-sidebar-filters.js) whenever the user picks any
  // === period other than "This season", since every one of those (Last 7/30 days, All time,
  // === Custom) can reach back before the current season and needs the un-scoped data. Resolves
  // === immediately if that upgrade already happened. fullHistoryLoadPromise caches the in-flight
  // === request so clicking two different non-season periods in quick succession shares one fetch
  // === instead of firing it twice. ===
  let fullHistoryLoadPromise = null;

  async function ensureFullHistoryLoaded() {
    if (STATE.fullHistoryLoaded) {
      return;
    }
    if (!fullHistoryLoadPromise) {
      fullHistoryLoadPromise = loadFullHistory();
    }
    await fullHistoryLoadPromise;
  }

  // === URL state (?player=TAG) — keeps the selected player reflected in the address bar so a
  // === refresh restores the same player, and the back button returns to the previous selection
  // === (or the Felles leaderboard, once there's nothing left to go back to). `suppressUrlPush`
  // === is set around the two callers that must NOT add a new history entry: the initial-load
  // === restore (we're already "at" this URL, pushing again would create a phantom duplicate) and
  // === the popstate handler itself (reacting to a navigation the user already made, pushing again
  // === would fight the back button instead of following it). ===
  let suppressUrlPush = false;

  function playerTagFromUrl() {
    return new URLSearchParams(window.location.search).get("player") || "";
  }

  function updateUrlForPlayer(tag) {
    const url = new URL(window.location.href);
    if (tag) {
      url.searchParams.set("player", tag);
    } else {
      url.searchParams.delete("player");
    }
    history.pushState({ tag: tag || null }, "", url);
  }

  function onPlayerSelected() {
    const select = document.getElementById("player-select");
    const tag = select.value;

    clearElement(document.getElementById("match-detail-content"));

    if (!suppressUrlPush) {
      updateUrlForPlayer(tag);
    }

    if (!tag) {
      renderAccountChips(null);
      STATE.playerLoadSeq++;
      STATE.tag = null;
      STATE.setRows = [];
      STATE.mateRows = [];
      STATE.rankHistory = [];
      renderAll();
      return;
    }

    loadPlayerData(tag);
  }

  document.getElementById("player-select").addEventListener("change", onPlayerSelected);

  // === Programmatic equivalent of a user picking `tag` from #player-select — used by the
  // === leaderboard's clickable rows so clicking a player is indistinguishable from selecting
  // === them in the sidebar (same load, same rendered page). ===
  function selectPlayer(tag) {
    document.getElementById("player-select").value = tag;
    onPlayerSelected();
  }

  // === Back/forward navigation — restore whichever player (or none, i.e. Felles) the URL now
  // === names, without pushing a further history entry of our own. ===
  window.addEventListener("popstate", function () {
    suppressUrlPush = true;
    selectPlayer(playerTagFromUrl());
    suppressUrlPush = false;
  });

  // === Browsing view toggle (no player selected) — the two icon buttons in the hero
  // === (#view-btn-leaderboard/#view-btn-maps). Switching TO the Kart view resets the mode and
  // === brawler/class filters, since updateFilterVisibilityForView() (stats-sidebar-filters.js)
  // === hides those two controls there — leaving a stale selection active but invisible would
  // === silently filter the map list with no way to see or clear it. ===
  function setBrowseView(view) {
    if (STATE.browseView === view) {
      return;
    }
    STATE.browseView = view;
    if (view === "maps") {
      STATE.mode = "All modes";
      STATE.filter = { kind: null, value: null };
    }
    renderAll();
  }

  document.getElementById("view-btn-leaderboard").addEventListener("click", function () {
    setBrowseView("leaderboard");
  });
  document.getElementById("view-btn-maps").addEventListener("click", function () {
    setBrowseView("maps");
  });

  // =========================================================================================
  // === LEADERBOARD (no player selected) ===
  // === Renders a ranked list of every tracked player by overall winrate, re-scoped by the same
  // === sidebar tree/mode/period/min-sets controls as player mode (see currentTreeRows() above and
  // === computeLeaderboardRows() in the DATA LAYER section). Pagination is a real prev/next pager
  // === over a fixed page size — NOT the teammate panel's cumulative "load more" pattern — since
  // === the leaderboard is always fully re-ranked, and only the current page's rows are ever
  // === materialized in the DOM. Column sort (STATE.leaderboardSort, applied by
  // === sortLeaderboardRows()) therefore re-sorts the FULL rankedRows array before pagination
  // === slices it, not just the current page's DOM rows — otherwise sorting would silently ignore
  // === every other page's rows and rank numbers ("#") would stop matching the sort order.
  // =========================================================================================

  const LEADERBOARD_PAGE_SIZE = 50;

  function sortLeaderboardRows(rankedRows) {
    const column = STATE.leaderboardSort.column;
    if (!column) {
      return;
    }
    const multiplier = STATE.leaderboardSort.direction === "asc" ? 1 : -1;
    rankedRows.sort(function (rowA, rowB) {
      if (column === "label") {
        return multiplier * rowA.label.localeCompare(rowB.label);
      }
      const valueA = column === "winrate" && rowA.winrate === null ? -1 : rowA[column];
      const valueB = column === "winrate" && rowB.winrate === null ? -1 : rowB[column];
      return multiplier * (valueA - valueB);
    });
  }

  function handleLeaderboardSort(column) {
    if (STATE.leaderboardSort.column === column) {
      STATE.leaderboardSort.direction = STATE.leaderboardSort.direction === "asc" ? "desc" : "asc";
    } else {
      STATE.leaderboardSort.column = column;
      STATE.leaderboardSort.direction = "desc";
    }
    STATE.leaderboardPage = 1;
    renderLeaderboard();
  }

  function buildLeaderboardPagination(totalRows, totalPages) {
    const wrapper = document.createElement("div");
    wrapper.className = "leaderboard-pagination";

    const prevButton = document.createElement("button");
    prevButton.type = "button";
    prevButton.className = "load-more-button";
    prevButton.textContent = LABELS.leaderboardPrevPage;
    prevButton.disabled = STATE.leaderboardPage === 1;
    prevButton.addEventListener("click", function () {
      STATE.leaderboardPage = Math.max(1, STATE.leaderboardPage - 1);
      renderLeaderboard();
    });
    wrapper.appendChild(prevButton);

    const pageInfo = document.createElement("span");
    pageInfo.className = "leaderboard-page-info";
    pageInfo.textContent =
      LABELS.leaderboardPageLabel + " " + STATE.leaderboardPage + " " +
      LABELS.leaderboardPageOfLabel + " " + totalPages;
    wrapper.appendChild(pageInfo);

    const nextButton = document.createElement("button");
    nextButton.type = "button";
    nextButton.className = "load-more-button";
    nextButton.textContent = LABELS.leaderboardNextPage;
    nextButton.disabled = STATE.leaderboardPage === totalPages;
    nextButton.addEventListener("click", function () {
      STATE.leaderboardPage = Math.min(totalPages, STATE.leaderboardPage + 1);
      renderLeaderboard();
    });
    wrapper.appendChild(nextButton);

    return wrapper;
  }

  function renderLeaderboard() {
    const container = document.getElementById("leaderboard-content");

    const filterSignature =
      STATE.mode + "||" + STATE.period + "||" + STATE.minSets + "||" +
      STATE.filter.kind + "||" + STATE.filter.value;
    if (filterSignature !== STATE.leaderboardFilterSignature) {
      STATE.leaderboardPage = 1;
      STATE.leaderboardFilterSignature = filterSignature;
    }

    if (STATE.leaderboardLoadError) {
      STATE.leaderboardExcludedCount = 0;
      setStatus(container, "error", LABELS.errorPrefix + STATE.leaderboardLoadError);
      return;
    }

    const { rankedRows, excludedCount } = computeLeaderboardRows();
    STATE.leaderboardExcludedCount = excludedCount;
    sortLeaderboardRows(rankedRows);

    if (rankedRows.length === 0) {
      setStatus(
        container,
        "empty",
        excludedCount > 0
          ? excludedCount + " " + LABELS.leaderboardExcludedSuffix
          : LABELS.noSetsRecorded
      );
      return;
    }

    const totalPages = Math.ceil(rankedRows.length / LEADERBOARD_PAGE_SIZE);
    STATE.leaderboardPage = Math.min(Math.max(1, STATE.leaderboardPage), totalPages);

    clearElement(container);

    const table = document.createElement("table");
    table.id = "leaderboard-table";

    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");
    // Column order: #, Player, Sets, W, L, D, Trend, Winrate. Rank and Trend have no `column`
    // entry — rank is a derived position, and Trend has no single-cell value to compare. This
    // table's own bespoke pager (Prev/Next over STATE.leaderboardSort, not renderSortableTable's
    // incremental "load more") re-sorts the FULL ranked list on every header click and re-renders
    // — same "sort everything, not just the loaded page" contract renderSortableTable
    // (stats-tables.js) gives the map/brawler/teammate tables, just implemented separately here
    // since the pagination shape differs.
    const columns = [
      { label: LABELS.leaderboardRankColumn, column: null },
      { label: LABELS.playerLabel, column: "label" },
      { label: LABELS.tableSets, column: "sets" },
      { label: LABELS.tableWins, column: "wins" },
      { label: LABELS.tableLosses, column: "losses" },
      { label: LABELS.tableDraws, column: "draws" },
      { label: LABELS.tableTrend, column: null },
      { label: LABELS.tableWinrate, column: "winrate" },
    ];
    columns.forEach(function (col) {
      const th = document.createElement("th");
      th.textContent = col.label;
      if (col.column) {
        if (STATE.leaderboardSort.column === col.column) {
          th.setAttribute("data-order", STATE.leaderboardSort.direction);
        }
        th.addEventListener("click", function () {
          handleLeaderboardSort(col.column);
        });
      }
      headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    const startIndex = (STATE.leaderboardPage - 1) * LEADERBOARD_PAGE_SIZE;
    const pageRows = rankedRows.slice(startIndex, startIndex + LEADERBOARD_PAGE_SIZE);

    pageRows.forEach(function (group, indexOnPage) {
      const tr = document.createElement("tr");
      tr.className = "leaderboard-row";
      tr.addEventListener("click", function () {
        selectPlayer(group.rows[0].player_tag);
      });
      tr.appendChild(makeCell(String(startIndex + indexOnPage + 1)));
      const playerIconId = STATE.rosterIconByTag.get(group.rows[0].player_tag);
      // group.rows is sorted ascending by ended_at (aggregate()'s own contract), so the last
      // entry is this player's most recent set within the active filters — its tier_name is
      // the closest available proxy for "current rank" without a separate rank-snapshot fetch.
      const currentTierName = group.rows[group.rows.length - 1].tier_name;
      const rankIconUrl = tierIconUrl(currentTierName);
      let currentRankBadge = null;
      if (rankIconUrl) {
        currentRankBadge = document.createElement("img");
        currentRankBadge.className = "leaderboard-rank-icon";
        currentRankBadge.src = rankIconUrl;
        currentRankBadge.alt = currentTierName;
        currentRankBadge.title = currentTierName;
        currentRankBadge.loading = "lazy";
      }
      tr.appendChild(
        buildRowIconCell(
          group.label,
          group.rows[0].player_tag,
          false,
          currentRankBadge ? [currentRankBadge] : null,
          profileIconUrl(playerIconId),
          PLAYER_ICON_FALLBACK_URL
        )
      );
      tr.appendChild(makeCell(String(group.sets)));
      tr.appendChild(makeCell(String(group.wins)));
      tr.appendChild(makeCell(String(group.losses)));
      tr.appendChild(makeCell(String(group.draws)));
      const trendCell = document.createElement("td");
      const sparkline = renderSparkline(group.rows);
      if (sparkline) {
        trendCell.appendChild(sparkline);
      }
      tr.appendChild(trendCell);
      tr.appendChild(buildWinrateCell(group.winrate));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);

    container.appendChild(table);
    container.appendChild(buildLeaderboardPagination(rankedRows.length, totalPages));
  }

  // =========================================================================================
  // === COMBINED RECENT MATCHES (no player selected) ===
  // === Same STATE.allSetRows bulk fetch the leaderboard table ranks (see loadLeaderboardData),
  // === just flattened to individual sets instead of grouped per player, newest first, paginated
  // === COMBINED_RECENT_PAGE_SIZE at a time. Respects the same mode/period/brawler-or-class
  // === filters as the rest of the sidebar (applyFilters) but ignores STATE.minSets — that
  // === threshold only makes sense for a per-player aggregate, not a raw list of sets. Reuses
  // === buildRecentRow's per-set row (map/brawler/rank/result cells, click-to-open match modal)
  // === via buildCombinedRecentRow, which just prepends a player identity cell so it's clear
  // === whose set each row is. Pagination reuses the leaderboard's own prev/next pager pattern
  // === (buildLeaderboardPagination) against STATE.combinedRecentPage instead of leaderboardPage.
  // =========================================================================================

  const COMBINED_RECENT_PAGE_SIZE = 10;

  function buildCombinedRecentRow(row) {
    const rowEl = buildRecentRow(row);
    rowEl.classList.add("recent-row--combined");

    const playerCell = document.createElement("div");
    playerCell.className = "recent-player-cell";
    const iconUrl = profileIconUrl(STATE.rosterIconByTag.get(row.player_tag));
    if (iconUrl) {
      const icon = document.createElement("img");
      icon.className = "recent-player-icon";
      icon.src = iconUrl;
      icon.alt = "";
      icon.loading = "lazy";
      icon.onerror = function () {
        icon.onerror = null;
        icon.className = "recent-player-placeholder";
        icon.removeAttribute("src");
      };
      playerCell.appendChild(icon);
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "recent-player-placeholder";
      playerCell.appendChild(placeholder);
    }
    const nameEl = document.createElement("span");
    nameEl.className = "recent-player-name";
    nameEl.textContent = STATE.rosterByTag.get(row.player_tag) || row.player_tag;
    playerCell.appendChild(nameEl);

    rowEl.insertBefore(playerCell, rowEl.firstChild);
    return rowEl;
  }

  function buildCombinedRecentPagination(totalPages) {
    const wrapper = document.createElement("div");
    wrapper.className = "leaderboard-pagination";

    const prevButton = document.createElement("button");
    prevButton.type = "button";
    prevButton.className = "load-more-button";
    prevButton.textContent = LABELS.leaderboardPrevPage;
    prevButton.disabled = STATE.combinedRecentPage === 1;
    prevButton.addEventListener("click", function () {
      STATE.combinedRecentPage = Math.max(1, STATE.combinedRecentPage - 1);
      renderCombinedRecent();
    });
    wrapper.appendChild(prevButton);

    const pageInfo = document.createElement("span");
    pageInfo.className = "leaderboard-page-info";
    pageInfo.textContent =
      LABELS.leaderboardPageLabel + " " + STATE.combinedRecentPage + " " +
      LABELS.leaderboardPageOfLabel + " " + totalPages;
    wrapper.appendChild(pageInfo);

    const nextButton = document.createElement("button");
    nextButton.type = "button";
    nextButton.className = "load-more-button";
    nextButton.textContent = LABELS.leaderboardNextPage;
    nextButton.disabled = STATE.combinedRecentPage === totalPages;
    nextButton.addEventListener("click", function () {
      STATE.combinedRecentPage = Math.min(totalPages, STATE.combinedRecentPage + 1);
      renderCombinedRecent();
    });
    wrapper.appendChild(nextButton);

    return wrapper;
  }

  function renderCombinedRecent() {
    const container = document.getElementById("combined-recent-content");

    const filterSignature =
      STATE.mode + "||" + STATE.period + "||" + STATE.filter.kind + "||" + STATE.filter.value;
    if (filterSignature !== STATE.combinedRecentFilterSignature) {
      STATE.combinedRecentPage = 1;
      STATE.combinedRecentFilterSignature = filterSignature;
    }

    if (STATE.leaderboardLoadError) {
      setStatus(container, "error", LABELS.errorPrefix + STATE.leaderboardLoadError);
      return;
    }

    const rows = applyFilters(STATE.allSetRows)
      .slice()
      .sort(function (rowA, rowB) {
        return new Date(rowB.ended_at) - new Date(rowA.ended_at);
      });

    if (rows.length === 0) {
      setStatus(container, "empty", LABELS.noSetsRecorded);
      return;
    }

    const totalPages = Math.ceil(rows.length / COMBINED_RECENT_PAGE_SIZE);
    STATE.combinedRecentPage = Math.min(Math.max(1, STATE.combinedRecentPage), totalPages);

    clearElement(container);

    const startIndex = (STATE.combinedRecentPage - 1) * COMBINED_RECENT_PAGE_SIZE;
    const pageRows = rows.slice(startIndex, startIndex + COMBINED_RECENT_PAGE_SIZE);

    const list = document.createElement("div");
    list.className = "recent-list";
    pageRows.forEach(function (row) {
      list.appendChild(buildCombinedRecentRow(row));
    });
    container.appendChild(list);

    container.appendChild(buildCombinedRecentPagination(totalPages));
  }

  // =========================================================================================
  // === GLOBAL MAP STATS (no player selected) ===
  // === computeGlobalMapRows (stats-state.js) does the actual aggregation; this just wires its
  // === output into the exact same renderMapTable the per-player Map section uses, so the two
  // === tables are visually identical and share one implementation. "global-map-table" (not
  // === "map-table") keeps it from colliding with the per-player table's id — both containers
  // === exist in the DOM at once, just never both visible. isPersonal=false is passed straight
  // === through to renderMapTable/openMapPreviewModal so a row's modal reads "everyone" rather
  // === than "personal" (see the MAP PREVIEW MODAL comment in stats-recent-matches.js).
  // =========================================================================================

  function renderGlobalMapTable() {
    const container = document.getElementById("global-map-content");

    if (STATE.leaderboardLoadError) {
      setStatus(container, "error", LABELS.errorPrefix + STATE.leaderboardLoadError);
      return;
    }

    const rows = computeGlobalMapRows();

    if (rows.length === 0) {
      setStatus(container, "empty", LABELS.noSetsRecorded);
      return;
    }

    renderMapTable(container, rows, "global-map-table", false);
  }

  // =========================================================================================
  // === GLOBAL BRAWLER STATS (no player selected, Statistikk/Kart view only) ===
  // === computeGlobalBrawlerRows (stats-state.js) aggregates our tracked roster's own picks per
  // === brawler, same "own roster only" scope computeGlobalMapRows uses for the map list above —
  // === this just wires its output into renderGlobalBrawlerTable (stats-tables.js), which builds
  // === the clickable table AND owns the click-to-expand "who did this brawler beat, and lose to"
  // === matchup breakdown (buildBrawlerExpandOpponentRows, same file — THAT part draws from every
  // === set participant, teammates and opponents included, same as the map breakdown does).
  // =========================================================================================

  function renderGlobalBrawlerTable() {
    const container = document.getElementById("global-brawler-content");

    if (STATE.leaderboardLoadError) {
      setStatus(container, "error", LABELS.errorPrefix + STATE.leaderboardLoadError);
      return;
    }

    const rows = computeGlobalBrawlerRows();

    if (rows.length === 0) {
      setStatus(container, "empty", LABELS.noSetsRecorded);
      return;
    }

    renderGlobalBrawlerListTable(container, rows);
  }

