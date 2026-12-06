// The workspace frame. It stays on <body> for the whole visit: Desk moves pages in and out,
// and lists, forms, reports and trees are Frappe's own pages, placed inside this frame.
import { ICONS, ITEM_ICONS, SAR } from "./icons";
import { editMenu } from "./editor";
import { HTML, CSS } from "./markup";

const HOST_ID = "advanced-workspace-host";
const FONT_URL = "/assets/advanced_workspace/fonts/ibm-plex-sans-arabic";

// The home is the app's own page, /desk/advanced-workspace. Sites from before it had a
// Workspace record of that name, which a Frappe that ranks workspaces first still opens.
// The route itself, not its text: "Advanced Workspace Module" holds the same words.
export const HOME_PAGE = "advanced-workspace";
export function isHome() {
	const route = frappe.get_route() || [];
	return (
		route[0] === HOME_PAGE || (route[0] === "Workspaces" && route[route.length - 1] === "Advanced Workspace")
	);
}

let syncFrame = null;

export function mount() {
	if (document.getElementById(HOST_ID)) {
		syncFrame?.();
		return;
	}
	const host = document.createElement("div");
	host.id = HOST_ID;
	document.body.appendChild(host);
	const scope = host.attachShadow({ mode: "open" });
	scope.innerHTML = `<style>${CSS}</style>${HTML}`;
	// Left by earlier versions, which kept the frame for anyone who had opened it once.
	localStorage.removeItem(`advanced_workspace_shell:${frappe.session.user}`);
	document.head.appendChild(pageStyle());
	document.documentElement.classList.add("aw-on");
	// Pages open at the whole width by default: Frappe's own "full width" setting, turned on
	// once in each browser. A user who turns it off afterwards keeps it off.
	if (!localStorage.getItem("advanced_workspace_full_width")) {
		localStorage.setItem("container_fullwidth", "true");
		localStorage.setItem("advanced_workspace_full_width", "1");
	}
	frappe.ui.toolbar?.set_fullwidth_if_enabled?.();
	run(scope);
}

// With the user's Search Bar off, Frappe builds no search, yet 16.5x's Ctrl+K still opens it
// and throws. The shortcut is left to Frappe whenever a search exists, and does nothing otherwise.
function quietShortcut() {
	const open = frappe.search && frappe.search.open_awesomebar_from_global_search_shortcut;
	const AwesomeBar = frappe.search && frappe.search.AwesomeBar;
	if (!open || open.awQuiet || !AwesomeBar || typeof AwesomeBar.prototype.open !== "function") return;
	const quiet = function (event) {
		if (frappe.app && frappe.app.awesome_bar) return open.apply(this, arguments);
		if (event && event.preventDefault) event.preventDefault();
		return false;
	};
	quiet.awQuiet = true;
	frappe.search.open_awesomebar_from_global_search_shortcut = quiet;
}

// Frappe's search, and the Ctrl+K that opens it, as Frappe would have set them up. Called once
// the desk has started: app_ready fires inside Frappe's Application constructor, while frappe.app
// is still a placeholder that the finished application then replaces.
// - 16.5x builds its search with the first page it draws; a desk that has drawn none (its home
//   not found, say) threw on Ctrl+K, so it is built the same way here.
// - 16.3x builds it with a workspace's sidebar, along with the notifications; the home is a page,
//   so the sidebar is asked for its standard items. 16.3x's search has no open() to tell by.
function ensureSearch() {
	const AwesomeBar = frappe.search && frappe.search.AwesomeBar;
	if (!frappe.app || !AwesomeBar || !(frappe.boot.desk_settings || {}).search_bar) return;
	try {
		if (typeof AwesomeBar.prototype.open === "function") {
			if (frappe.app.awesome_bar) return;
			const bar = new AwesomeBar();
			bar.setup(".navbar-modal-search-mobile");
			frappe.app.awesome_bar = bar;
			return;
		}
		const sidebar = frappe.app.sidebar;
		if (sidebar && typeof sidebar.add_standard_items === "function" && !sidebar.standard_items_setup) {
			sidebar.add_standard_items();
		}
	} catch (error) {
		console.error("Advanced Workspace: could not set up Frappe's search.", error);
	}
}

// Rules for the page around the frame. Fonts are declared here, not in the shadow root,
// because a font face only loads from the document.
function pageStyle() {
	const faces = [400, 500, 600, 700]
		.map(
			(weight) =>
				`@font-face { font-family: "IBM Plex Sans Arabic"; font-style: normal; font-weight: ${weight}; font-display: swap; src: url("${FONT_URL}/ibm-plex-sans-arabic-${weight}.woff2") format("woff2"); }`
		)
		.join("\n");
	const style = document.createElement("style");
	style.textContent = `
  ${faces}
  html.aw-on { --font-stack: "IBM Plex Sans Arabic", "InterVariable", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  :root { --aw-side: clamp(200px, 14vw, 260px); --aw-rail: 60px; }
  /* wider while the menu is edited, so names show beside their buttons; the page moves over with
     it, as the menu is part of the layout and never lies over the page */
  @media (min-width: 1024px) { html.aw-arranging { --aw-side: 320px; } }
  body.aw-framed .body-sidebar-container { display: none !important; }
  body.aw-framed .sidebar-toggle-btn { display: none !important; }
  /* Frappe 16.5x's dock, the column of app icons: the frame's bar and menu stand in for it */
  html.aw-on .dock { display: none !important; }
  /* and its side panels (notifications), lifted out of the hidden sidebar to sit under the bar */
  body > .sidebar-panel { position: fixed !important; top: 42px !important; bottom: 0; left: 0 !important; right: auto !important; z-index: 1030; height: auto !important; min-height: 0 !important; }
  html[dir="ltr"] body > .sidebar-panel { left: auto !important; right: 0 !important; }
  body > .frappe-menu { z-index: 1030 !important; }
  body > .dropdown-notifications { position: fixed; top: 42px; bottom: 0; left: 0; z-index: 1030; width: 360px; max-width: 100vw; }
  body > .dropdown-notifications .notifications-list { position: absolute; inset: 0; width: 100% !important; min-width: 0 !important; height: 100% !important; min-height: 0; }
  /* the period and company fields of a module home: Frappe's own, shown in the frame's bar */
  #advanced-workspace-host > .aw-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  #advanced-workspace-host > .aw-filters .frappe-control { margin: 0; }
  #advanced-workspace-host > .aw-filters .form-group { margin: 0; }
  #advanced-workspace-host > .aw-filters :is(.control-label, .help-box) { display: none; }
  #advanced-workspace-host > .aw-filters .form-control { height: 28px; min-height: 28px; font-size: var(--text-sm, 12.5px); }
  #advanced-workspace-host > .aw-filters .aw-filter-preset { width: 150px; }
  #advanced-workspace-host > .aw-filters :is(.aw-filter-from, .aw-filter-to) { width: 128px; }
  #advanced-workspace-host > .aw-filters .aw-filter-company { width: 190px; }
  #advanced-workspace-host > .aw-filters .aw-filters-note { color: var(--text-muted); font-size: var(--text-xs, 11.5px); }
  @media (max-width: 640px) {
    #advanced-workspace-host > .aw-filters { width: 100%; }
    #advanced-workspace-host > .aw-filters > .aw-filter { flex: 1 1 calc(50% - 4px); width: auto; }
    #advanced-workspace-host > .aw-filters .form-control { height: 36px; font-size: 16px; }
  }
  body.aw-framed .main-section { position: fixed !important; inset: 42px var(--aw-side) 0 0; width: auto !important; height: auto !important; }
  html[dir="ltr"] body.aw-framed .main-section { inset: 42px 0 0 var(--aw-side); }
  body.aw-framed.aw-no-side .main-section { inset: 42px var(--aw-rail) 0 0; }
  html[dir="ltr"] body.aw-framed.aw-no-side .main-section { inset: 42px 0 0 var(--aw-rail); }
  /* Frappe centres a table row's edit window on the whole screen, which put its start under the
     menu; in the frame it is centred on the page beside the menu (or rail) and opens below the bar */
  @media (min-width: 1024px) {
    body.aw-framed { --aw-start: var(--aw-side); }
    body.aw-framed.aw-no-side { --aw-start: var(--aw-rail); }
    body.aw-framed .grid-row-open .form-in-grid {
      inset-inline: var(--aw-start) 0; transform: none;
      width: calc((100% - var(--aw-start)) * 0.8); top: calc(42px + 3vh);
    }
  }
  html[dir="ltr"] body > .dropdown-notifications { left: auto; right: 0; }
  /* Frappe's dark theme: the workspace takes Frappe's own surfaces, lines and inks, so it
     sits with Frappe's dark pages; the light values are the fallbacks inside its styles. */
  html[data-theme="dark"] #advanced-workspace-host {
    --aw-page: var(--bg-color);
    --aw-panel: var(--card-bg);
    --aw-hover: var(--fg-hover-color);
    --aw-tint: var(--subtle-fg);
    --aw-line: var(--border-color);
    --aw-line-strong: var(--dark-border-color);
    --aw-ink: var(--heading-color);
    --aw-text: var(--text-color);
    --aw-muted: var(--text-muted);
    --aw-faint: var(--text-light);
    --aw-brand: #5fc4b5;
    --aw-brand-solid: #1d7a6e;
    --aw-chrome: #0f2f2b;
    --aw-ok-bg: var(--surface-green-1, #0b2e1c);
    --aw-ok: var(--ink-green-3, #58c08e);
    --aw-warn-bg: var(--surface-amber-1, #371e06);
    --aw-warn: var(--ink-amber-3, #e79913);
    --aw-bad-bg: var(--surface-red-1, #361515);
    --aw-bad: var(--ink-red-4, #fc7474);
    --aw-info-bg: var(--surface-blue-1, #0e2037);
    --aw-info: var(--ink-blue-3, #5aaef2);
    --aw-pill: var(--surface-gray-2, #2b2b2b);
    color-scheme: dark;
  }
  /* Forms keep Frappe's own components; the workspace gives them its colours only: green as
     Frappe's primary colour (the active tab, checks, the main button), green table heads, and a
     green tint on the active tab where MYSYS paints it peach (and no peach on section heads). */
  html.aw-on {
    --primary: #005751 !important;
    --aw-f-brand: #005751;
    --aw-f-brand-ink: #005751;
    --aw-f-tint: #e6f1ef;
  }
  html.aw-on[data-theme="dark"] {
    --primary: #1d7a6e !important;
    --aw-f-brand: #1d7a6e;
    --aw-f-brand-ink: #5fc4b5;
    --aw-f-tint: #1a2d2a;
  }
  /* Frappe 16 draws the table's frame on .form-grid-container (grey): in the head's teal, so no
     grey rim stands round the head's corners */
  html.aw-on .form-layout :is(.form-grid-container, .form-grid) { border-color: var(--aw-f-brand); }
  /* the column titles only: the filter row Frappe adds under them keeps its own colours */
  html.aw-on .form-layout .form-grid .grid-heading-row > .grid-row:not(:has(.filter-row)) { background-color: var(--aw-f-brand); color: #fff; }
  html.aw-on .form-layout .form-grid .grid-heading-row > .grid-row:not(:has(.filter-row)) :is(.data-row, .col) { background-color: transparent; }
  html.aw-on .form-layout .form-grid .grid-heading-row > .grid-row:not(:has(.filter-row)) :is(.static-area, .row-index, .grid-static-col, .col) { color: #fff; }
  html.aw-on .form-layout .form-grid .grid-heading-row > .grid-row:not(:has(.filter-row)) input[type="checkbox"] { border-color: rgba(255, 255, 255, 0.7); }
  /* the head's icons (the columns' gear) in white on the teal */
  html.aw-on .form-layout .form-grid .grid-heading-row > .grid-row:not(:has(.filter-row)) { --icon-stroke: #fff; --icon-fill: transparent; }
  html.aw-on .form-layout .form-grid .grid-heading-row > .grid-row:not(:has(.filter-row)) :is(svg, .icon) { color: #fff; stroke: #fff; }
  /* table rows as compact as their head: Frappe fixes each cell at 43px with 10px padding (head 29px) */
  html.aw-on .form-layout .form-grid .grid-body .grid-row > .data-row > .col { height: 32px; padding-top: 6px; padding-bottom: 6px; }
  html.aw-on .form-layout .form-grid .grid-body .grid-row .editable-row :is(.form-control, .like-disabled-input) { height: 32px; }
  /* Frappe keeps a table 75px tall (its head and one 43px row): with 32px rows that left an empty grey band */
  html.aw-on .form-layout .form-grid { min-height: 0; }
  /* a row's cells are the table's own: no field line inside them */
  html.aw-on .form-layout .form-grid :is(.form-control, .like-disabled-input) { border-color: transparent; }
  /* tabs look like what they are, buttons: each in a light line, tinted under the pointer, the open one
     filled with its title in bold */
  html.aw-on .form-tabs-list .form-tabs .nav-item .nav-link {
    border: 1px solid var(--aw-f-line, rgba(0, 87, 81, .38)); border-radius: 8px; color: var(--text-color);
    transition: background-color .15s, border-color .15s, color .15s;
  }
  html.aw-on .form-tabs-list .form-tabs .nav-item .nav-link:hover { background-color: var(--aw-f-tint); border-color: var(--aw-f-brand); color: var(--aw-f-brand-ink); }
  html.aw-on .form-tabs-list .form-tabs .nav-item .nav-link.active {
    background-color: var(--aw-f-tint); color: var(--aw-f-brand-ink); border-color: var(--aw-f-brand); font-weight: 600;
  }
  html.aw-on .form-tab-content .section-head { background-color: transparent; }
  html.aw-on .btn.btn-primary { background-color: var(--aw-f-brand) !important; border-color: var(--aw-f-brand) !important; color: #fff !important; }
  /* a light line round every field of a form, so a field reads as a box on the page; green on focus */
  html.aw-on .form-layout :is(.form-control, .like-disabled-input, .ql-container) {
    border: 1px solid var(--aw-f-line, rgba(0, 87, 81, .38));
  }
  html.aw-on .form-layout :is(.form-control, .input-with-feedback):focus { border-color: var(--aw-f-brand); }
  html.aw-on[data-theme="dark"] { --aw-f-line: rgba(95, 196, 181, .4); }
  /* tighter forms: Frappe pads each tab 15px a side with a 5px margin (45px between tab names), each
     column 15px a side (30px between fields) and leaves 16px under each field */
  /* on a form's page only: Frappe's dialogs (quick entry) keep their own spacing */
  html.aw-on .page-container .form-tabs-list .form-tabs .nav-item .nav-link { padding-inline: 10px; margin-inline: 3px; }
  html.aw-on .page-container .form-layout .form-column { padding-inline: 5px; }
  html.aw-on .page-container .form-layout .form-group { margin-bottom: 6px; }
  /* !important: older versions of the mysys app set .form-section { padding-bottom: 15px !important } */
  html.aw-on .page-container .form-layout .form-section { padding-bottom: 8px !important; }
  /* a folded section is its title alone: nothing under it */
  html.aw-on .page-container .form-layout .form-section:has(> .section-head.collapsed) { padding-bottom: 0 !important; }
  /* section titles line up with the fields under them (the column's 5px), 8px above and below */
  html.aw-on .page-container .form-layout .form-section .section-head { padding: 8px 5px; }
  html.aw-on .page-container .form-layout .form-section .section-body { padding-top: 6px; }
  /* the tab bar: Frappe gives each tab 10px above and below and 7px/9px inside (a 58px bar) */
  html.aw-on .page-container .form-tabs-list .form-tabs .nav-item .nav-link { margin-block: 5px; padding-block: 4px; }
  html.aw-on .page-container .form-tabs-list .form-tabs .nav-item .nav-link.active { padding-bottom: 4px; }
  html.aw-on .page-container .form-tab-content { margin-top: 2px; }
  /* a field's help text keeps clear of the next field */
  html.aw-on .page-container .form-layout .form-group .help-box { margin-bottom: 4px; }
  /* the menu editor's icon grid, in Frappe's dialog: Frappe's own surfaces and lines, the chosen
     icon in the workspace's green */
  .aw-icon-pick { display: grid; grid-template-columns: repeat(auto-fill, minmax(38px, 1fr)); gap: 6px; max-height: 214px; overflow-y: auto; padding: 2px; }
  .aw-icon-pick button { display: grid; place-items: center; height: 38px; padding: 0; border: 1px solid var(--border-color); border-radius: var(--border-radius); background: var(--control-bg); color: var(--text-color); }
  .aw-icon-pick button:hover { border-color: var(--gray-500, #a0aec0); }
  .aw-icon-pick button:focus-visible { outline: 2px solid var(--aw-f-brand, #005751); outline-offset: 1px; }
  .aw-icon-pick button.on { border-color: var(--aw-f-brand, #005751); box-shadow: inset 0 0 0 1px var(--aw-f-brand, #005751); background: var(--aw-f-tint, #e6f1ef); color: var(--aw-f-brand-ink, #005751); }
  .aw-icon-pick button.is-auto { grid-column: span 3; display: flex; justify-content: center; gap: 6px; font-size: var(--text-sm, 12px); }
  .aw-icon-pick svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .aw-icon-pick [data-auto-icon] { display: grid; }
  @media (max-width: 1023px) {
    body.aw-framed .main-section, html[dir="ltr"] body.aw-framed .main-section,
    body.aw-framed.aw-no-side .main-section, html[dir="ltr"] body.aw-framed.aw-no-side .main-section { inset: 42px 0 0 0; }
  }
`;
	return style;
}

function run(scope) {
	const LANG = frappe.boot.lang || "en";
	// Written in English and translated as Frappe translates: locale/ar.po, context "Advanced Workspace".
	const t = (text) => __(text, null, "Advanced Workspace");
	const one = (selector) => scope.querySelector(selector);
	const all = (selector) => [...scope.querySelectorAll(selector)];
	const esc = (value) => frappe.utils.escape_html(value == null ? "" : String(value));
	const app = one(".aw");
	app.dir = frappe.utils.is_rtl() ? "rtl" : "ltr";
	all("[data-t]").forEach((el) => {
		el.textContent = t(el.dataset.t);
	});
	all("[data-t-title]").forEach((el) => {
		el.title = t(el.dataset.tTitle);
		el.setAttribute("aria-label", el.title);
	});
	// a name for screen readers only: a tooltip over the whole menu would sit on its lists
	all("[data-t-label]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.tLabel)));
	const main = one("[data-main]");
	const CHEVRON = '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
	const icon = (name) => `<svg viewBox="0 0 24 24">${ICONS[name] || ICONS.box}</svg>`;
	const KIND_ICONS = { dt: "doc", tree: "tree", page: "window", rp: "chart", url: "link" };
	// its own icon, else the icon of what it opens, else one for its kind
	const itemIcon = (item) => item.i || ITEM_ICONS[item.n] || KIND_ICONS[item.t] || "doc";
	const KIND_WORDS = { tree: "Tree", page: "Page", rp: "Report", url: "Link" };
	const api = (args) => frappe.xcall("advanced_workspace.api.home", args);

	let home = null;
	let current = null;
	let company = localStorage.getItem("advanced_workspace_company") || null;
	let request = 0;

	// The period the figures cover. A ready-made one ("ytd", "month"…) is kept across visits and
	// counted again each day; dates the user typed last for this visit only.
	const PRESETS = ["ytd", "month", "last_month", "last_30", "last_year", "custom"];
	const PRESET_WORDS = {
		ytd: "Year to date", month: "This month", last_month: "Last month", last_30: "Last 30 days",
		last_year: "Last year", custom: "Custom dates",
	};
	const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
	function presetRange(name) {
		const today = new Date();
		const y = today.getFullYear();
		const m = today.getMonth();
		if (name === "month") return [iso(new Date(y, m, 1)), iso(today)];
		if (name === "last_month") return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
		if (name === "last_30") return [iso(new Date(y, m, today.getDate() - 29)), iso(today)];
		if (name === "last_year") return [iso(new Date(y - 1, 0, 1)), iso(new Date(y - 1, 11, 31))];
		return [iso(new Date(y, 0, 1)), iso(today)];
	}
	const period = (() => {
		const saved = localStorage.getItem("advanced_workspace_period");
		let preset = PRESETS.includes(saved) ? saved : "ytd";
		let range = presetRange(preset);
		if (preset === "custom") {
			let dates = null;
			try {
				dates = JSON.parse(sessionStorage.getItem("advanced_workspace_dates"));
			} catch (error) {
				// a broken entry: the year to date
			}
			if (dates && dates[0] && dates[1]) range = dates;
			else preset = "ytd"; // typed dates last for the visit they were typed in
		}
		return { preset, from: range[0], to: range[1] };
	})();
	// A server not yet restarted ignores the dates and sends the year to date: the fields say so
	// rather than show dates the figures do not follow.
	let periodOn = true;
	function periodSupported(yes) {
		periodOn = yes;
		if (!filters || yes) return;
		const [from, to] = presetRange("ytd");
		quietly(() =>
			Promise.all([filters.preset.set_value("ytd"), filters.from.set_value(from), filters.to.set_value(to)])
		);
		["preset", "from", "to"].forEach((name) => {
			filters[name].$input.prop("disabled", true).attr("title", t("The dates work once the server restarts."));
		});
		// said where it is seen, not only in a tooltip: locked fields read as broken otherwise
		if (!filters.note) {
			filters.note = document.createElement("small");
			filters.note.className = "aw-filters-note";
			filters.note.textContent = t("The dates work once the server restarts.");
			filters.preset.$wrapper.closest(".aw-filters")[0].prepend(filters.note);
		}
	}

	// The period and company are Frappe's own fields (Select, Date with Frappe's date picker, Link):
	// made once in the page, outside the frame's shadow root so Frappe's styles and pickers reach
	// them, and shown in the bar through a slot. `quietly` sets them without a reload each time.
	let filters = null;
	let setting = 0;
	// Frappe sets a field's value and runs its onchange a moment later: the guard holds until then
	const quietly = (fn) => {
		setting += 1;
		Promise.resolve()
			.then(fn)
			.catch(() => {})
			.finally(() => setTimeout(() => (setting -= 1), 0));
	};
	function makeFilters() {
		if (filters) return filters;
		const box = document.createElement("div");
		box.slot = "aw-filters";
		box.className = "aw-filters";
		scope.host.appendChild(box);
		const field = (df, value) => {
			const cell = document.createElement("div");
			cell.className = `aw-filter aw-filter-${df.fieldname}`;
			box.appendChild(cell);
			const control = frappe.ui.form.make_control({
				parent: cell,
				df: { ...df, label: t(df.label), placeholder: t(df.label) },
				render_input: true,
			});
			control.refresh();
			quietly(() => control.set_value(value));
			return control;
		};
		filters = {
			preset: field(
				{
					fieldtype: "Select",
					fieldname: "preset",
					label: "Period",
					options: PRESETS.map((value) => ({ value, label: t(PRESET_WORDS[value]) })),
					onchange: () => !setting && onFilter("preset"),
				},
				period.preset
			),
			from: field({ fieldtype: "Date", fieldname: "from", label: "From", onchange: () => !setting && onFilter("from") }, period.from),
			to: field({ fieldtype: "Date", fieldname: "to", label: "To", onchange: () => !setting && onFilter("to") }, period.to),
		};
		if (home.companies.length > 1) {
			filters.company = field(
				{
					fieldtype: "Link",
					fieldname: "company",
					label: "Company",
					options: "Company",
					onchange: () => !setting && onFilter("company"),
				},
				company || home.companies[0]
			);
		}
		return filters;
	}

	function onFilter(kind) {
		if (!current) return;
		if (kind === "company") {
			const value = filters.company.get_value();
			if (!value || value === company) return;
			company = value;
			localStorage.setItem("advanced_workspace_company", company);
			return show(current);
		}
		if (kind === "preset") {
			const preset = filters.preset.get_value();
			if (!preset || preset === period.preset) return;
			if (preset === "custom") {
				setPeriod("custom", period.from, period.to);
				filters.from.$input.trigger("focus");
				return;
			}
			setPeriod(preset);
			quietly(() => Promise.all([filters.from.set_value(period.from), filters.to.set_value(period.to)]));
			return show(current);
		}
		// dates take effect once both make a period; a from past the to takes the to along
		// (and the other way round), rather than the two swapping places unseen
		let from = filters.from.get_value();
		let to = filters.to.get_value();
		if (!from || !to || (from === period.from && to === period.to)) return;
		if (from > to) {
			if (kind === "from") to = from;
			else from = to;
		}
		setPeriod("custom", from, to);
		quietly(() =>
			Promise.all([
				filters.preset.set_value("custom"),
				filters.from.set_value(period.from),
				filters.to.set_value(period.to),
			])
		);
		show(current);
	}

	function setPeriod(preset, from, to) {
		period.preset = preset;
		[period.from, period.to] = preset === "custom" ? [from, to].sort() : presetRange(preset);
		localStorage.setItem("advanced_workspace_period", preset);
		if (preset === "custom") sessionStorage.setItem("advanced_workspace_dates", JSON.stringify([period.from, period.to]));
	}

	function compact(value) {
		const abs = Math.abs(value);
		if (abs >= 1e6) return (value / 1e6).toFixed(2) + " M";
		if (abs >= 1e4) return (value / 1e3).toFixed(1) + " K";
		return Number(value.toFixed(2)).toLocaleString("en-US");
	}

	function money(currency) {
		if (currency === "SAR") return SAR;
		return currency ? `<small>${esc(currency)}</small>` : "";
	}

	const DRAWER_WIDTH = 1023;
	const closeDrawer = () => app.classList.remove("is-open");

	function open(item) {
		closeDrawer();
		if (item.t === "page") frappe.set_route(item.n);
		else if (item.t === "url" && item.n.startsWith("/desk/")) frappe.set_route(item.n.slice(6));
		else if (item.t === "url") window.location.href = item.n;
		else if (item.t === "rp") frappe.set_route("query-report", item.n);
		else if (item.t === "tree") frappe.set_route("Tree", item.n);
		else frappe.set_route("List", item.n);
	}

	// On the closed rail, which module's list is open is kept here rather than left to :hover: a
	// list stays a moment after the pointer leaves it, and while the pointer heads for the open
	// list across other icons (the slanting way to a lower entry), those icons wait instead of
	// taking over. The pointer is heading for the list when it stays between the lines from where
	// it was to the list's near corners.
	const fly = (() => {
		let shown = null;
		let timer = 0;
		const trail = [];
		// where the pointer has been in the last moment: older places say nothing of where it heads
		one("[data-side]").addEventListener("mousemove", (event) => {
			trail.push([event.clientX, event.clientY, event.timeStamp]);
			while (trail.length > 2 && event.timeStamp - trail[0][2] > 120) trail.shift();
		});
		const aiming = () => {
			if (!shown || trail.length < 2) return false;
			const box = shown.querySelector(".aw-sub").getBoundingClientRect();
			const ahead = document.documentElement.dir === "rtl" ? -1 : 1;
			const edge = ahead > 0 ? box.left : box.right;
			const [x0, y0, t0] = trail[0];
			const [x1, y1, t1] = trail[trail.length - 1];
			if (t1 - t0 > 120) return false;
			if ((x1 - x0) * ahead <= 0 || (edge - x1) * ahead <= 0) return false;
			const slope = (x, y, cornerY) => (cornerY - y) / ((edge - x) * ahead);
			return slope(x1, y1, box.top) < slope(x0, y0, box.top) && slope(x1, y1, box.bottom) > slope(x0, y0, box.bottom);
		};
		const show = (row) => {
			clearTimeout(timer);
			if (shown && shown !== row) shown.classList.remove("is-fly");
			shown = row;
			if (row) row.classList.add("is-fly");
		};
		// after a pause, the list under the pointer is the one open, or none
		const settle = (wait) => {
			clearTimeout(timer);
			timer = setTimeout(() => show(all("[data-nav] .aw-mod").find((row) => row.matches(":hover")) || null), wait);
		};
		return {
			enter(row) {
				if (!shown || shown === row || !aiming()) show(row);
				else settle(300);
			},
			leave(row) {
				if (shown === row) settle(250);
			},
		};
	})();

	function buildNav() {
		const nav = one("[data-nav]");
		nav.innerHTML = home.modules
			.map(
				(mod) => `
    <div class="aw-mod" data-key="${esc(mod.key)}">
      <button class="aw-mod-btn" aria-expanded="false" aria-label="${esc(mod.label)}">${icon(mod.icon)}<span>${esc(mod.label)}</span>${
					mod.items.length ? CHEVRON : ""
				}</button>
      <div class="aw-sub"><b class="aw-fly-title">${esc(mod.label)}</b>${mod.items
				.map((item, i) => `<button data-i="${i}">${icon(itemIcon(item))}<span>${esc(item.l)}</span></button>`)
				.join("")}</div>
    </div>`
			)
			.join("");
		all(".aw-mod").forEach((row) => {
			const mod = home.modules.find((m) => m.key === row.dataset.key);
			row.querySelector(".aw-mod-btn").addEventListener("click", () => {
				if (mod.link) return open(mod.link);
				// Nothing closes by itself: a list collapsing above the pointer is what shook the menu.
				const button = row.querySelector(".aw-mod-btn");
				const isOpen = row.classList.contains("open");
				const shown = current === mod && isHome();
				if (!isOpen || shown) {
					row.classList.toggle("open", !isOpen);
					button.setAttribute("aria-expanded", !isOpen);
				}
				if (!shown) goHome(mod);
			});
			row.querySelectorAll("[data-i]").forEach((btn) =>
				btn.addEventListener("click", () => open(mod.items[btn.dataset.i]))
			);
			// On the closed rail the list opens beside the icon, level with it; near the bottom of
			// the screen it rises as far as it must to fit, and scrolls only when the screen is too short.
			const level = () => {
				if (!app.classList.contains("is-closed") || window.innerWidth <= DRAWER_WIDTH) return;
				const sub = row.querySelector(".aw-sub");
				const icon = row.querySelector(".aw-mod-btn").getBoundingClientRect();
				const top = Math.round(icon.top);
				const place = () => {
					const margin = 12;
					const ceiling = 52;
					const tall = sub.scrollHeight;
					const room = window.innerHeight - margin - ceiling;
					const start = Math.max(ceiling, tall > room ? ceiling : Math.min(top, window.innerHeight - margin - tall));
					const high = Math.min(tall, room);
					sub.style.setProperty("--fly-top", `${start}px`);
					sub.style.setProperty("--fly-max", `${high}px`);
					// the bridge spans the icon and the list, however far the list rose
					const from = Math.min(start, top);
					sub.style.setProperty("--fly-bridge", `${from}px`);
					sub.style.setProperty("--fly-bridge-h", `${Math.max(start + high, Math.round(icon.bottom)) - from}px`);
				};
				place();
				requestAnimationFrame(place);
			};
			row.addEventListener("mouseenter", level);
			row.addEventListener("focusin", level);
			row.addEventListener("mouseenter", () => fly.enter(row));
			row.addEventListener("mouseleave", () => fly.leave(row));
		});
	}

	// A module's home. After Stripe, Ramp and the Business Central role centre: one panel of
	// figures led by the module's first, each with its last twelve months; what waits for
	// someone; the latest documents in a dense table; then every document with a way to make
	// one. Colour is kept for status. Every number opens the list behind it.
	const DOC_TYPES = ["dt", "tree", "page"];
	const label = (mod, doctype) => (mod.items.find((item) => item.n === doctype) || {}).l || __(doctype);
	const full = (value) => Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
	// The lead figure takes the first column over every row; the rest fill up to three
	// columns beside it, and blank cells close the last row so no gap shows.
	const grid = (n) => {
		const others = Math.max(n - 1, 0);
		// up to four in one row; past that, three or four columns, whichever leaves fewer blanks
		let cols = Math.max(Math.min(others, 4), 1);
		if (others > 4) {
			const blanksFor = (c) => Math.ceil(others / c) * c - others;
			cols = blanksFor(4) < blanksFor(3) ? 4 : 3;
		}
		const rows = Math.max(1, Math.ceil(others / cols));
		return { cols, rows, blanks: others ? cols * rows - others : 0, odd: others % 2 === 1 };
	};
	const blanks = (count) => '<div class="aw-cell blank" aria-hidden="true"></div>'.repeat(count);
	// Document cells: up to five in a row, otherwise the count of 3, 4 or 5 that leaves the
	// fewest empty places in the last row.
	const docColumns = (n) => {
		if (n <= 5) return Math.max(n, 1);
		const empty = (c) => Math.ceil(n / c) * c - n;
		return [4, 3, 5].reduce((best, c) => (empty(c) < empty(best) ? c : best), 4);
	};

	function layout(mod) {
		const items = mod.items.map((item, i) => [item, i]);
		// documents get a cell each; trees, pages, reports and links sit in the side list
		const docs = items.filter(([item]) => item.t === "dt");
		const more = items.filter(([item]) => item.t !== "dt");
		const tools = `<span class="aw-bar-tools"><slot name="aw-filters"></slot><button data-refresh title="${t("Refresh")}" aria-label="${t("Refresh")}"><svg viewBox="0 0 24 24">${
			ICONS.refresh
		}</svg></button></span>`;
		// Cells of the final size, so nothing moves when the figures land.
		const n = mod.n || 0;
		const shape = grid(n);
		const cells =
			Array.from(
				{ length: n },
				(_, i) => `<div class="aw-cell is-wait${i === 0 ? " hero" : ""}" aria-hidden="true"><i></i><i></i></div>`
			).join("") + blanks(shape.blanks);
		const docCells = docs
			.map(
				([item, i]) => `<div class="aw-dc" data-doc="${i}">
        <div class="aw-dc-head">
          <button class="aw-dc-name" data-link="${i}">${icon(itemIcon(item))}<span>${esc(item.l)}</span></button>
          <span data-new-slot></span>
        </div>
        <div class="aw-dc-num" data-num><b class="aw-dash">—</b></div>
        <div class="aw-dc-notes" data-notes></div>
      </div>`
			)
			.join("");
		const tiles = more
			.map(
				([item, i]) => `<button class="aw-tile" data-link="${i}">
        <span class="aw-tile-ico">${icon(itemIcon(item))}</span>
        <span class="aw-tile-text"><b>${esc(item.l)}</b><small>${t(KIND_WORDS[item.t] || "Link")}</small></span>
        <svg class="aw-go" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>`
			)
			.join("");
		main.innerHTML = `
    <div class="aw-bar"><h2>${t("Overview")}</h2>${tools}</div>
    ${
		n
			? `<section class="aw-figs${n === 1 ? " solo" : ""}" data-figs style="--cols: ${shape.cols}; --rows: ${shape.rows}">${cells}</section>`
			: ""
	}
    ${
		docs.length
			? `<div class="aw-bar aw-bar-sub"><h2>${t("Documents")}</h2><span class="aw-attn" data-attn hidden></span></div>
    <section class="aw-docs" style="--dcols: ${docColumns(docs.length)}">${docCells}</section>`
			: ""
	}
    ${
		more.length
			? `<div class="aw-bar aw-bar-sub"><h2>${t("Reports and pages")}</h2></div>
    <section class="aw-tiles" style="--tcols: ${docColumns(more.length)}">${tiles}</section>`
			: ""
	}
    ${
		docs.length
			? `<section class="aw-panel">
      <header class="aw-panel-head"><div><h2>${t("Latest documents")}</h2><p data-recent-sub>${t("Loading")}</p></div></header>
      <div class="aw-items" data-recent></div>
    </section>`
			: ""
	}`;
		makeFilters();
		one("[data-refresh]").addEventListener("click", () => show(mod, true));
		all("[data-link]").forEach((el) => el.addEventListener("click", () => open(mod.items[el.dataset.link])));
	}

	// A line of the last twelve months, oldest first, with the area under it barely tinted.
	function spark(series, tall) {
		if (!series || series.length < 2 || !series.some((v) => v)) return "";
		const w = 120;
		const h = 32;
		const top = Math.max(...series);
		const low = Math.min(0, ...series);
		const span = top - low || 1;
		const points = series.map((v, i) => [(i / (series.length - 1)) * w, h - 3 - ((v - low) / span) * (h - 6)]);
		const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
		const [lx, ly] = points[points.length - 1];
		return `<svg class="aw-spark${tall ? " tall" : ""}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="0,${h} ${line} ${w},${h}"/><polyline points="${line}"/>
      <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="2.2"/></svg>`;
	}

	function amount(value, isMoney, currency) {
		return `<span dir="ltr">${compact(value)}</span>${isMoney ? money(currency) : ""}`;
	}

	function cell(card, i, currency) {
		const hero = i === 0;
		const dated = card.cur != null;
		const delta =
			card.delta == null
				? ""
				: `<span class="aw-delta${card.delta < 0 ? " down" : ""}"><svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg>${Math.abs(
						card.delta
				  )}%</span>`;
		const [lastName, beforeName] = periodOn ? monthNames() : [t("This month"), t("Last month")];
		const compare = dated
			? `<p class="aw-cmp"><span>${lastName} <b dir="ltr">${compact(card.cur)}</b></span><span>${beforeName} <b dir="ltr">${compact(card.prev || 0)}</b></span></p>`
			: "";
		return `<button class="aw-cell${hero ? " hero" : ""}" data-kpi="${i}" title="${esc(card.l)}: ${full(card.v)}">
      <span class="aw-cell-label"><span>${esc(card.l)}</span>${delta}</span>
      <span class="aw-cell-value">${amount(card.v, card.m, currency)}</span>
      ${spark(card.series, hero)}${compare}</button>`;
	}

	// The two months a figure compares: "This month" and "Last month" when the period runs to
	// today's month, otherwise their names.
	const monthOnly = new Intl.DateTimeFormat(LANG === "ar" ? "ar-SA-u-nu-latn-ca-gregory" : "en-GB", { month: "long", year: "numeric" });
	function monthNames() {
		const end = new Date(`${period.to}T00:00:00`);
		const now = new Date();
		if (end.getFullYear() === now.getFullYear() && end.getMonth() === now.getMonth()) return [t("This month"), t("Last month")];
		return [monthOnly.format(end), monthOnly.format(new Date(end.getFullYear(), end.getMonth() - 1, 1))];
	}

	function paintKpis(mod, data) {
		if (filters?.company && data.company && filters.company.get_value() !== data.company) {
			quietly(() => filters.company.set_value(data.company));
		}
		const box = one("[data-figs]");
		if (!box) return;
		const cards = data.kpis || [];
		const shape = grid(cards.length);
		box.style.setProperty("--cols", shape.cols);
		box.style.setProperty("--rows", shape.rows);
		box.classList.toggle("solo", cards.length === 1);
		box.classList.toggle("odd", shape.odd);
		box.innerHTML = cards.length
			? cards.map((card, i) => cell(card, i, data.currency)).join("") + blanks(shape.blanks)
			: `<div class="aw-none">${t("This module has no statistics.")}</div>`;
		all("[data-kpi]").forEach((el) =>
			el.addEventListener("click", () => frappe.set_route(...cards[el.dataset.kpi].route))
		);
	}

	// What waits, written under the document it belongs to.
	const NOTES = {
		late: { tone: "late", text: "overdue" },
		soon: { tone: "soon", text: "due within 7 days" },
		draft: { tone: "draft", text: "drafts awaiting approval" },
	};
	const STATUS_TONE = {
		Paid: "ok", Completed: "ok", Submitted: "ok", Closed: "ok", Delivered: "ok", "To Bill": "ok",
		Unpaid: "warn", "Partly Paid": "warn", "To Deliver and Bill": "warn", "To Deliver": "warn",
		"To Receive and Bill": "warn", "To Receive": "warn", "Partially Paid": "warn",
		Overdue: "bad", Cancelled: "bad", "Overdue and Discounted": "bad",
		Draft: "draft", Return: "plain", "Credit Note Issued": "plain", "Debit Note Issued": "plain",
	};

	function queueRoute(row) {
		if (row.k === "draft") return frappe.set_route("List", row.dt, { ...(row.f || {}), docstatus: 0 });
		frappe.route_options = {
			...(row.f || {}),
			docstatus: 1,
			outstanding_amount: [">", 0],
			due_date: row.k === "late" ? ["<", row.today] : ["between", [row.today, row.week]],
		};
		frappe.set_route("List", row.dt);
	}

	function paintLists(mod, data) {
		const docs = data.docs || {};
		// a server not yet restarted sends no queue: its drafts stand in for it
		const queue =
			data.queue ||
			Object.entries(docs)
				.filter(([, figures]) => figures.drafts)
				.map(([doctype, figures]) => ({ k: "draft", dt: doctype, c: figures.drafts }));
		const order = { late: 0, soon: 1, draft: 2 };

		all("[data-doc]").forEach((cellEl) => {
			const item = mod.items[cellEl.dataset.doc];
			const figures = docs[item.n];
			const num = cellEl.querySelector("[data-num]");
			if (figures) {
				num.innerHTML =
					figures.cur || figures.prev
						? `<b dir="ltr">${figures.cur.toLocaleString("en-US")}</b><small>${t(periodOn ? "In the period" : "This month")} · ${t(
								periodOn ? "The period before" : "Last month"
						  )} <span dir="ltr">${figures.prev.toLocaleString("en-US")}</span></small>`
						: `<b class="aw-dash">0</b><small>${t(periodOn ? "Nothing new in the period" : "Nothing new this month")}</small>`;
				if (figures.new) {
					cellEl.querySelector("[data-new-slot]").innerHTML = `<button class="aw-plus" data-new title="${t(
						"New"
					)}: ${esc(item.l)}" aria-label="${t("New")}: ${esc(item.l)}">${icon("plus")}<span>${t("New")}</span></button>`;
					cellEl.querySelector("[data-new]").addEventListener("click", () => frappe.new_doc(item.n));
				}
			}
			const notes = queue.filter((row) => row.dt === item.n).sort((a, b) => order[a.k] - order[b.k]);
			const box = cellEl.querySelector("[data-notes]");
			box.innerHTML = notes
				.map(
					(row, k) => `<button class="aw-note ${NOTES[row.k].tone}" data-note="${k}">
            <i></i><b dir="ltr">${row.c.toLocaleString("en-US")}</b><span>${t(NOTES[row.k].text)}</span>${
							row.v ? `<em>${amount(row.v, true, data.currency)}</em>` : ""
						}</button>`
				)
				.join("");
			box.querySelectorAll("[data-note]").forEach((el) => el.addEventListener("click", () => queueRoute(notes[el.dataset.note])));
		});

		const attn = one("[data-attn]");
		if (attn) {
			const total = queue.reduce((sum, row) => sum + row.c, 0);
			attn.hidden = !total;
			attn.textContent = `${total.toLocaleString("en-US")} ${t("need action")}`;
		}

		paintRecent(mod, data);
	}

	// The latest documents: the last ten, each a small card of its own, with who it was with,
	// what and when, the amount signed by which way the money went, and its state as a badge.
	const RECENT_LIMIT = 10;
	const LOCALE = LANG === "ar" ? "ar-SA-u-nu-latn-ca-gregory" : "en-GB";
	const atTime = new Intl.DateTimeFormat(LOCALE, { hour: "numeric", minute: "2-digit" });
	const onWeekday = new Intl.DateTimeFormat(LOCALE, { weekday: "long" });
	const onDate = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "long" });
	const onDateYear = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "long", year: "numeric" });
	const dateOf = (value) => new Date(String(value).replace(" ", "T").slice(0, 19));
	function whenText(date) {
		const today = new Date();
		const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
		const days = Math.round((start(today) - start(date)) / 86400000);
		const time = atTime.format(date);
		if (days === 0) return `${t("Today")} ${time}`;
		if (days === 1) return `${t("Yesterday")} ${time}`;
		if (days > 1 && days < 7) return `${onWeekday.format(date)} ${time}`;
		return (date.getFullYear() === today.getFullYear() ? onDate : onDateYear).format(date);
	}
	// some translations carry direction marks or pictographs the font has no glyph for
	const plainText = (text) =>
		String(text)
			.replace(/[‎‏‪-‮⁦-⁩]/g, "")
			.replace(/\p{Extended_Pictographic}|️/gu, "")
			.trim();
	// two letters for the avatar: the first of each of two words, or the first two of one
	function initials(text) {
		const words = plainText(text).split(/\s+/).filter(Boolean);
		if (!words.length) return "";
		const pair = words.length > 1 ? [...words[0]][0] + [...words[1]][0] : [...words[0]].slice(0, 2).join("");
		return pair;
	}
	const PILL_ICON = {
		ok: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.5"/></svg>',
		bad: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>',
		warn: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
		draft: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>',
		plain: '<i class="dot"></i>',
	};
	const documentsWord = (n) =>
		n === 1 ? t("1 document") : n === 2 ? t("2 documents") : `${n.toLocaleString("en-US")} ${t("documents")}`;

	function recentItem(mod, row, i, currency) {
		// a document that is never submitted has no draft or submitted state to show
		const name = row.status || (row.sub ? (row.ds === 2 ? "Cancelled" : row.ds === 0 ? "Draft" : "Submitted") : null);
		const tone = STATUS_TONE[name] || "plain";
		const kind = label(mod, row.dt);
		const party = plainText(row.party || row.title || "");
		const value = row.amount;
		const negative = value != null && value < 0;
		const sign = row.flow === "in" ? "+" : negative || row.flow === "out" ? "−" : "";
		const tint = row.flow === "in" ? "in" : negative || row.flow === "back" ? "back" : "";
		return `<button class="aw-item" data-act="${i}" title="${esc(kind)} ${esc(row.name)}">
        <span class="aw-item-ava ${row.flow || ""}" aria-hidden="true">${esc(initials(party || kind))}</span>
        <span class="aw-item-main">
          <b>${esc(party || kind)}</b>
          <small>${party ? `${esc(kind)} · ` : ""}<span class="aw-item-no"><span dir="ltr">${esc(row.name)}</span> · </span>${esc(
						whenText(dateOf(row.created))
					)}</small>
        </span>
        ${
					value != null
						? `<span class="aw-item-amt ${tint}"><span dir="ltr">${sign}${full(Math.abs(value))}</span>${money(row.currency || currency)}</span>`
						: ""
				}
        ${name ? `<span class="aw-pill ${tone}">${PILL_ICON[tone]}<span>${esc(plainText(__(name)))}</span></span>` : ""}
        <svg class="aw-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>
      </button>`;
	}

	function paintRecent(mod, data) {
		const box = one("[data-recent]");
		if (!box) return;
		const recent = (data.recent || []).slice(0, RECENT_LIMIT);
		const sub = one("[data-recent-sub]");
		if (!recent.length) {
			if (sub) sub.textContent = t("Nothing yet");
			box.innerHTML = `<div class="aw-empty">
          <svg viewBox="0 0 24 24"><path d="M3 13l2.5-7.5A2 2 0 0 1 7.4 4h9.2a2 2 0 0 1 1.9 1.5L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/></svg>
          <b>${t("No documents in this period")}</b><p>${t("Documents made in this section in the chosen period show up here.")}</p></div>`;
			box.style.removeProperty("--rows");
			return;
		}
		if (sub) sub.textContent = `${documentsWord(recent.length)} · ${t("newest")} ${whenText(dateOf(recent[0].created))}`;
		box.style.setProperty("--rows", Math.ceil(recent.length / 2));
		box.innerHTML = recent.map((row, i) => recentItem(mod, row, i, data.currency)).join("");
		box.querySelectorAll("[data-act]").forEach((el) =>
			el.addEventListener("click", () => frappe.set_route("Form", recent[el.dataset.act].dt, recent[el.dataset.act].name))
		);
	}

	const CACHE_MS = 5 * 60 * 1000;
	const cacheKey = (mod, part) =>
		`advanced_workspace:${frappe.session.user}:${LANG}:${mod.key}:${company || ""}:${period.from}:${period.to}:${part}`;
	function cached(mod, part) {
		try {
			const saved = JSON.parse(sessionStorage.getItem(cacheKey(mod, part)));
			return saved && Date.now() - saved.at < CACHE_MS ? saved.data : null;
		} catch (error) {
			return null;
		}
	}

	// The lists come back at once; the figures can take seconds on a large ledger,
	// so the two are asked for side by side and each paints when it lands.
	async function load(mod, part, paint, fresh, mine) {
		const saved = !fresh && cached(mod, part);
		if (saved) return paint(mod, saved);
		try {
			const data = await api({
				action: "module", key: mod.key, company, part, from_date: period.from, to_date: period.to, fresh: fresh ? 1 : 0,
			});
			try {
				sessionStorage.setItem(cacheKey(mod, part), JSON.stringify({ at: Date.now(), data }));
			} catch (error) {
				// storage full: the figures still show
			}
			if (mine === request) {
				periodSupported(Boolean(data.period));
				paint(mod, data);
			}
		} catch (error) {
			if (mine !== request) return;
			const boxes = part === "kpis" ? ["[data-figs]"] : ["[data-recent]"];
			boxes.forEach((selector) => {
				const box = one(selector);
				if (box) box.innerHTML = `<div class="aw-none">${t("Could not load. Open the module again.")}</div>`;
			});
		}
	}

	function show(mod, fresh) {
		current = mod;
		one("[data-title]").textContent = mod.label;
		all(".aw-mod").forEach((row) => row.classList.toggle("on", row.dataset.key === mod.key));
		const mine = ++request;
		layout(mod);
		main.scrollTop = 0;
		load(mod, "lists", paintLists, fresh, mine);
		if (mod.n) load(mod, "kpis", paintKpis, fresh, mine);
	}

	function sync() {
		const framed = !isHome();
		document.body.classList.toggle("aw-framed", framed);
		app.classList.toggle("is-framed", framed);
		const route = frappe.get_route() || [];
		const name = ["query-report", "List", "Form", "Tree"].includes(route[0]) ? route[1] : route[0];
		all(".aw-sub button").forEach((btn) => btn.classList.remove("on"));
		if (!framed || !name || !home) return;
		for (const row of all(".aw-mod")) {
			const mod = home.modules.find((m) => m.key === row.dataset.key);
			const i = mod.items.findIndex((item) => item.n === name);
			if (i < 0) continue;
			// The open module wins when several hold this document.
			if (row.classList.contains("open") || !one(".aw-mod.open")) {
				row.classList.add("open");
				row.querySelector(`[data-i="${i}"]`)?.classList.add("on");
				return;
			}
		}
	}

	function goHome(mod) {
		if (!isHome()) frappe.set_route(HOME_PAGE);
		show(mod);
	}

	// The menu, arranged in place: the side panel opens (from the rail, or as the drawer on a
	// phone) while it is edited, and the menu is drawn again from what was saved.
	let arranging = false;
	async function arrangeMenu() {
		if (arranging) return;
		arranging = true;
		const edit = one("[data-edit]");
		edit.classList.add("on");
		const wasClosed = app.classList.contains("is-closed");
		app.classList.remove("is-closed");
		document.body.classList.remove("aw-no-side");
		document.documentElement.classList.add("aw-arranging");
		if (window.innerWidth <= DRAWER_WIDTH) app.classList.add("is-open");
		let modules = null;
		try {
			modules = await editMenu({
				nav: one("[data-nav]"),
				side: one("[data-side]"),
				t,
				esc,
				icon,
				canAddModule: home.can_add_module,
			});
		} catch (error) {
			console.error(error);
		}
		if (modules) home.modules = modules;
		app.classList.toggle("is-closed", wasClosed);
		document.body.classList.toggle("aw-no-side", wasClosed);
		document.documentElement.classList.remove("aw-arranging");
		closeDrawer();
		edit.classList.remove("on");
		arranging = false;
		buildNav();
		sync();
		if (modules && isHome()) {
			const again = home.modules.find((m) => m.key === current?.key) || home.modules.find((m) => !m.link);
			if (again) {
				one(`.aw-mod[data-key="${again.key}"]`)?.classList.add("open");
				show(again);
			}
		}
	}

	// Frappe's own notifications, with their tabs, reading and counts. They sit in the Desk
	// sidebar, hidden behind this frame, so they move to <body>, where their code keeps working
	// on the same element: a side panel on Frappe 16.5x, a dropdown before it.
	function wireNotifications() {
		const bell = one("[data-bell]");
		const count = one("[data-bell-count]");
		const panels = frappe.ui.sidebar_panels;
		if (panels && typeof panels.toggle === "function") return wirePanel(bell, count, panels);
		const panel = document.querySelector(".dropdown-notifications");
		if (!panel) {
			bell.hidden = true;
			return;
		}
		const source = document.querySelector(".sidebar-notification-count");
		const showCount = () => {
			const text = source ? source.textContent.trim() : "";
			count.textContent = text;
			count.hidden = !text || source.classList.contains("hidden");
		};
		if (source) {
			new MutationObserver(showCount).observe(source, {
				childList: true,
				characterData: true,
				subtree: true,
				attributes: true,
			});
			showCount();
		}
		document.body.appendChild(panel);
		bell.addEventListener("click", (event) => {
			// Frappe closes the panel on any click outside it, and this button is outside.
			event.stopPropagation();
			panel.classList.toggle("hidden");
			if (!panel.classList.contains("hidden")) window.jQuery(panel).trigger("show.bs.dropdown");
		});
		document.addEventListener("click", (event) => {
			if (!event.composedPath().includes(panel)) panel.classList.add("hidden");
		});
	}

	function followCount(count, source) {
		const show = () => {
			const text = source ? source.textContent.trim() : "";
			count.textContent = text;
			count.hidden = !text || source.classList.contains("hidden");
		};
		if (!source) return;
		new MutationObserver(show).observe(source, { childList: true, characterData: true, subtree: true, attributes: true });
		show();
	}

	function wirePanel(bell, count, panels) {
		followCount(count, document.querySelector(".sidebar-notification .notification-count"));
		bell.addEventListener("click", (event) => {
			// the panel's own dismissal reads a click outside it as a close
			event.stopPropagation();
			const panel = panels.get && panels.get("notifications");
			if (!panel || !panel.$panel) return;
			if (panel.$panel[0].parentElement !== document.body) document.body.appendChild(panel.$panel[0]);
			panels.toggle("notifications");
		});
	}

	// Each part of the bar is wired on its own: a Frappe version without one of the things it
	// uses (an older one has no frappe.ui.create_menu, for one) loses that part, not the workspace.
	function safely(part, wire) {
		try {
			wire();
		} catch (error) {
			console.error(`Advanced Workspace: ${part} is unavailable on this Frappe version.`, error);
		}
	}

	function wireTop() {
		// Frappe's own search window: its button sits in the Desk sidebar (or, on older Frappe,
		// its navbar) behind this frame.
		safely("search", () => {
			// A user whose Search Bar is off in their settings has no Frappe search, so the bar
			// shows none either; and Frappe 16.5x's Ctrl+K, which would throw, is quieted.
			if (frappe.boot.desk_settings && !frappe.boot.desk_settings.search_bar) {
				one("[data-search]").style.display = "none";
				quietShortcut();
				return;
			}
			ensureSearch();
			one("[data-search]").addEventListener("click", () => {
				const bar = frappe.app && frappe.app.awesome_bar;
				if (bar && typeof bar.open === "function") return bar.open();
				const opener =
					document.querySelector("#navbar-modal-search") ||
					document.querySelector(".navbar-modal-search-mobile") ||
					document.querySelector("#navbar-search");
				if (!opener) return;
				if (opener.matches("input")) opener.focus();
				opener.click();
			});
		});
		safely("full screen", () =>
			one("[data-full]").addEventListener("click", () =>
				document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
			)
		);
		safely("theme", () => {
			const theme = one("[data-theme]");
			if (!frappe.ui.ThemeSwitcher) return (theme.hidden = true);
			theme.addEventListener("click", () => new frappe.ui.ThemeSwitcher().show());
		});
		safely("notifications", wireNotifications);
		safely("menu editing", () => {
			// for whoever may write the menu's modules: Frappe's own permission on them
			if (!home.can_edit) return;
			const edit = one("[data-edit]");
			edit.hidden = false;
			edit.addEventListener("click", arrangeMenu);
		});
		safely("language", () => {
			const language = one("[data-lang]");
			const target = LANG === "ar" ? "en" : "ar";
			language.textContent = target === "ar" ? "العربية" : "English";
			language.addEventListener("click", async () => {
				language.disabled = true;
				await api({ action: "language", lang: target });
				window.location.reload();
			});
		});
		one("[data-go-home]").addEventListener("click", () => {
			const first = home.modules.find((m) => m.key === "accounts") || home.modules.find((m) => !m.link);
			if (first) goHome(first);
		});
		one("[data-scrim]").addEventListener("click", closeDrawer);
		const setClosed = (closed) => {
			app.classList.toggle("is-closed", closed);
			document.body.classList.toggle("aw-no-side", closed);
		};
		if (localStorage.getItem("advanced_workspace_side") === "rail") setClosed(true);
		one("[data-toggle]").addEventListener("click", () => {
			if (window.innerWidth <= DRAWER_WIDTH) return app.classList.toggle("is-open");
			const closed = !app.classList.contains("is-closed");
			setClosed(closed);
			localStorage.setItem("advanced_workspace_side", closed ? "rail" : "full");
		});
		const avatar = one("[data-user-btn]");
		avatar.innerHTML = home.image
			? `<img src="${esc(home.image)}" alt="">`
			: esc(frappe.get_abbr(home.full_name || frappe.session.user));
		safely("account menu", () => wireAccountMenu(avatar));
	}

	const toProfile = () =>
		frappe.ui.toolbar && frappe.ui.toolbar.route_to_user
			? frappe.ui.toolbar.route_to_user()
			: frappe.set_route("Form", "User", frappe.session.user);

	// The workspace's menu in Frappe's search (Ctrl+K): every module and every entry in it, found
	// by any part of its name in Arabic or English, whatever the language of the desk. Frappe's
	// searchable functions match from the start of a name only, so the menu joins the results of
	// get_executables, scored by Frappe's own fuzzy match like every other result there.
	function wireMenuSearch() {
		const utils = frappe.search && frappe.search.utils;
		if (!utils || typeof utils.get_executables !== "function" || typeof utils.fuzzy_search !== "function") return;
		const entries = [];
		const listed = new Set();
		home.modules.forEach((mod) => {
			entries.push({ names: mod.names || [mod.label], shown: mod.label, where: "", run: () => goHome(mod) });
			mod.items.forEach((item) => {
				// a document in several modules opens the same list: one result, under its first module
				const target = `${item.t}:${item.n}`;
				if (listed.has(target)) return;
				listed.add(target);
				entries.push({ names: item.names || [item.l], shown: item.l, where: mod.label, run: () => open(item) });
			});
		});
		const escape = (text) => frappe.utils.escape_html(String(text));
		const original = utils.awMenuOriginal || utils.get_executables;
		utils.awMenuOriginal = original;
		utils.get_executables = function (keywords) {
			const results = original.call(this, keywords);
			const typed = (keywords || "").trim();
			if (typed.length < 2) return results;
			entries.forEach((entry) => {
				let best = null;
				entry.names.forEach((name) => {
					const found = utils.fuzzy_search(typed, name, true);
					if (found && found.score && (!best || found.score > best.score)) best = { ...found, name };
				});
				if (!best) return;
				const also = best.name !== entry.shown ? ` <span class="text-muted">(${escape(entry.shown)})</span>` : "";
				const where = entry.where ? ` <span class="text-muted">· ${escape(entry.where)}</span>` : "";
				results.push({
					type: "Executable",
					value: best.marked_string + also + where,
					index: best.score,
					match: best.name,
					onclick: entry.run,
				});
			});
			return results;
		};
	}

	// The entries of Frappe's own sidebar menu, made with the same calls, for when that menu
	// was never built: Frappe 16.3x builds it with a workspace's sidebar, and the home is a page.
	function standardItems() {
		const toolbar = frappe.ui.toolbar || {};
		return [
			{ name: "website", label: __("Website"), icon: "web", onClick: () => window.open(window.location.origin) },
			{ is_divider: true },
			frappe.ui.ThemeSwitcher && {
				name: "theme",
				label: __("Toggle Theme"),
				icon: "monitor",
				onClick: () => new frappe.ui.ThemeSwitcher().show(),
			},
			toolbar.toggle_full_width && {
				name: "toggle-full-width",
				label: __("Toggle Full Width"),
				icon: "maximize",
				onClick: () => toolbar.toggle_full_width(),
			},
			toolbar.setup_session_defaults &&
				(frappe.boot.session_defaults || []).length && {
					name: "session-defaults",
					label: __("Session Defaults"),
					icon: "sliders-horizontal",
					onClick: () => toolbar.setup_session_defaults(),
				},
			{
				name: "reload",
				label: __("Reload"),
				icon: "rotate-ccw",
				onClick: () => (toolbar.clear_cache ? toolbar.clear_cache() : window.location.reload()),
			},
			{ is_divider: true },
			{ name: "logout", label: __("Logout"), icon: "log-out", onClick: () => frappe.app.logout() },
		].filter(Boolean);
	}

	function wireAccountMenu(avatar) {
		// Frappe 16.5x builds its user menu for any button: the same menu its dock opens.
		const sidebar = frappe.app && frappe.app.sidebar;
		if (sidebar && typeof sidebar.create_user_menu === "function" && frappe.ui.Dropdown) {
			const $avatar = window.jQuery(avatar);
			sidebar.create_user_menu({ parent: $avatar, button: $avatar, side: "bottom", align: "end" });
			// "Manage Dock" arranges the dock, which the workspace's bar and menu stand in for
			const dockItem = __("Manage Dock");
			avatar.addEventListener("click", () =>
				setTimeout(() =>
					document.querySelectorAll('[role="menuitem"]').forEach((item) => {
						if (item.textContent.trim() === dockItem) item.hidden = true;
					})
				)
			);
			return;
		}
		// Before it, the menu at the top of its sidebar, under the avatar.
		if (typeof frappe.ui.create_menu === "function") {
			const items = frappe.app.sidebar?.sidebar_header?.dropdown_items || [];
			keepSubmenusBeside();
			frappe.ui.create_menu({
				aw_root: true,
				parent: window.jQuery(avatar),
				// Measures from the avatar's far edge, so the menu stays on screen either way round.
				open_on_left: true,
				menu_items: [
					{ name: "my-profile", label: "My Profile", icon: "user", onClick: toProfile },
					{ is_divider: true },
					...(items.length ? items.filter((item) => item.name !== "edit-sidebar") : standardItems()),
				],
			});
			return;
		}
		// An older Frappe has no such menu: a small one of the workspace's own, with Frappe's words.
		const entries = [
			{ label: __("My Settings"), run: toProfile },
			frappe.ui.ThemeSwitcher && { label: __("Toggle Theme"), run: () => new frappe.ui.ThemeSwitcher().show() },
			{
				label: __("Reload"),
				run: () => (frappe.ui.toolbar && frappe.ui.toolbar.clear_cache ? frappe.ui.toolbar.clear_cache() : window.location.reload()),
			},
			null,
			{ label: __("Log out"), run: () => frappe.app.logout() },
		];
		const menu = document.createElement("div");
		menu.className = "aw-menu";
		menu.setAttribute("role", "menu");
		menu.hidden = true;
		entries.forEach((entry) => {
			if (entry === null) {
				menu.appendChild(Object.assign(document.createElement("hr"), { className: "aw-menu-line" }));
				return;
			}
			if (!entry) return;
			const button = document.createElement("button");
			button.type = "button";
			button.setAttribute("role", "menuitem");
			button.textContent = entry.label;
			button.addEventListener("click", () => {
				menu.hidden = true;
				entry.run();
			});
			menu.appendChild(button);
		});
		avatar.parentElement.appendChild(menu);
		avatar.setAttribute("aria-haspopup", "menu");
		avatar.addEventListener("click", (event) => {
			event.stopPropagation();
			menu.hidden = !menu.hidden;
		});
		document.addEventListener("click", (event) => {
			if (!event.composedPath().includes(menu)) menu.hidden = true;
		});
		document.addEventListener("keydown", (event) => {
			if (event.key === "Escape") menu.hidden = true;
		});
	}

	// Frappe opens a submenu on the side the language reads towards. This menu hangs at the
	// screen's edge, so that side has no room, and Frappe then pins the submenu on top of its
	// parent. For this menu only, open each submenu beside its parent on a side with room.
	function keepSubmenusBeside() {
		const Menu = frappe.ui.menu;
		if (!Menu || Menu.prototype.awBeside) return;
		const ours = (menu) => {
			let root = menu;
			while (root && root.opts && root.opts.parent_menu) root = frappe.menu_map[root.opts.parent_menu];
			return Boolean(root && root.opts && root.opts.aw_root);
		};
		const show = Menu.prototype.show;
		Menu.prototype.show = function (...args) {
			show.apply(this, args);
			if (!this.opts || !this.opts.nested || !this.opts.parent_menu || !ours(this)) return;
			const el = this.template.get(0);
			const parent = frappe.menu_map[this.opts.parent_menu].template.get(0).getBoundingClientRect();
			const width = el.offsetWidth;
			const gap = 4;
			const edge = 8;
			const fits = (x) => x >= edge && x + width <= window.innerWidth - edge;
			const toward = frappe.utils.is_rtl() ? parent.left - width - gap : parent.right + gap;
			const away = frappe.utils.is_rtl() ? parent.right + gap : parent.left - width - gap;
			const left = fits(toward) ? toward : fits(away) ? away : Math.max(edge, window.innerWidth - width - edge);
			el.style.left = `${Math.round(left)}px`;
			const top = parseFloat(el.style.top) || 0;
			if (top + el.offsetHeight > window.innerHeight - edge) {
				el.style.top = `${Math.max(edge, window.innerHeight - el.offsetHeight - edge)}px`;
			}
		};
		Menu.prototype.awBeside = true;
	}

	(async () => {
		try {
			home = await api({ action: "home" });
		} catch (error) {
			main.innerHTML = `<div class="aw-empty">${t("The workspace could not load. Reload the page.")}</div>`;
			return;
		}
		wireTop();
		buildNav();
		safely("menu search", wireMenuSearch);
		syncFrame = sync;
		frappe.router.on("change", sync);
		sync();
		const first = home.modules.find((m) => m.key === "accounts") || home.modules.find((m) => !m.link);
		if (!first) {
			main.innerHTML = `<div class="aw-empty">${t(
				"No modules are assigned to your account. Ask your administrator for a role."
			)}</div>`;
			one("[data-title]").textContent = t("Workspace");
			return;
		}
		if (!one(".aw-mod.open")) one(`.aw-mod[data-key="${first.key}"]`)?.classList.add("open");
		show(first);
	})();
}
