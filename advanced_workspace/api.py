"""What the signed-in user may see of the workspace.

Lists go through frappe.get_list, so a user's roles and User Permissions
apply to every figure: nothing is counted that they could not open.
"""

import json

import frappe
from frappe import _
from frappe.utils import add_days, add_months, flt, get_first_day, getdate, nowdate

from advanced_workspace.access import ADVANCED_ROLE, ITEM_DT, MODULE_DT, ROLE_DT


def _query_has_function(name):
	"""Whether this Frappe's query builder takes `name` in dict fields ({"YEAR": ...}).

	The list grows between releases: YEAR is in Frappe 16.5x, not in 16.2x."""
	try:
		from frappe.database.query import FUNCTION_MAPPING
	except ImportError:
		return False
	return name in FUNCTION_MAPPING


# Labels are English, as in Frappe; their Arabic is in locale/ar.po under this context, and a
# site's own labels can be translated in Frappe's Translation list, with or without it.
CONTEXT = "Advanced Workspace"
ITEM_TYPES = {"DocType": "dt", "Report": "rp", "Page": "page", "URL": "url"}


@frappe.whitelist()
def home(action=None, key=None, company=None, lang=None, part=None, from_date=None, to_date=None, fresh=None):
	if frappe.session.user == "Guest" or frappe.get_cached_value("User", frappe.session.user, "user_type") != "System User":
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	if ADVANCED_ROLE not in frappe.get_roles():
		frappe.throw(_("Not permitted"), frappe.PermissionError)
	if action == "home":
		profile = frappe.db.get_value("User", frappe.session.user, ["full_name", "user_image"], as_dict=True)
		return {
			"modules": visible_modules(),
			"companies": companies(),
			"full_name": profile.full_name,
			"image": profile.user_image,
			# who may arrange the menu: whoever may write its modules
			"can_edit": bool(frappe.has_permission(MODULE_DT, "write")),
			"can_add_module": bool(frappe.has_permission(MODULE_DT, "create")),
		}
	if action == "language":
		return set_language(lang)
	if action == "module":
		return module_figures(key, company, part, from_date, to_date, fresh)
	frappe.throw(_("Unknown action"))


def set_language(lang):
	if lang not in ("ar", "en"):
		frappe.throw(_("Unknown language"))
	# saved through the document, which clears the user's cached session and language
	user = frappe.get_doc("User", frappe.session.user)
	user.language = lang
	user.save(ignore_permissions=True)
	return lang


# ---------------------------------------------------------------------- menu


def label(text):
	return _(text, context=CONTEXT) if text else ""


def label_names(text):
	"""A label in each language the workspace speaks, the user's own first: Frappe's search
	finds a menu entry by any of them, whatever the language of the desk."""
	if not text:
		return []
	return list(dict.fromkeys([label(text), _(text, lang="ar", context=CONTEXT), _(text, lang="en", context=CONTEXT), text]))


def item_kind(item):
	if item.item_type == "DocType" and item.doc_view == "Tree":
		return "tree"
	return ITEM_TYPES.get(item.item_type, "dt")


def has_item_icons():
	"""Items have their own icon once the site is migrated; until then the code reads none."""
	return frappe.get_meta(ITEM_DT).has_field("icon")


def item_fields():
	# rights, like the icon, once the site is migrated
	rights = ("rights",) if frappe.get_meta(ITEM_DT).has_field("rights") else ()
	return ITEM_FIELDS + (("icon",) if has_item_icons() else ()) + rights


def load_modules():
	"""The menu is whatever the settings table says, read fresh on each request."""
	rows = frappe.get_all(
		MODULE_DT,
		filters={"enabled": 1},
		order_by="sequence asc",
		fields=["name", "label", "icon", "direct_link"],
	)
	names = [row.name for row in rows]
	if not names:
		return []
	items = frappe.get_all(
		ITEM_DT,
		filters={"parent": ["in", names], "parenttype": MODULE_DT, "enabled": 1},
		fields=["parent", "label", "item_type", "target", "url", "doc_view", *(["icon"] if has_item_icons() else [])],
		order_by="idx asc",
	)
	stats = frappe.get_all(
		"Advanced Workspace Stat",
		filters={"parent": ["in", names], "parenttype": MODULE_DT},
		order_by="idx asc",
		fields=["parent", "label", "stat_type", "document", "sum_field", "date_field", "filters", "ledger_root"],
	)
	module_roles = frappe.get_all(
		ROLE_DT, filters={"parent": ["in", names], "parenttype": MODULE_DT}, fields=["parent", "role"]
	)
	out = []
	for row in rows:
		kpis = []
		for stat in stats:
			if stat.parent != row.name:
				continue
			if stat.stat_type == "Ledger":
				kpis.append({"l": label(stat.label), "k": "gl", "root": stat.ledger_root})
			else:
				kpis.append(
					{
						"l": label(stat.label),
						"k": "sum" if stat.stat_type == "Sum" else "count",
						"dt": stat.document,
						"f": stat.sum_field if stat.stat_type == "Sum" else None,
						"d": stat.date_field or None,
						"w": json.loads(stat.filters) if stat.filters else {},
					}
				)
		out.append(
			{
				"key": row.name,
				"label": label(row.label),
				"names": label_names(row.label),
				"icon": row.icon,
				"direct": row.direct_link,
				"kpis": kpis,
				"roles": [r.role for r in module_roles if r.parent == row.name],
				"items": [
					{
						"t": item_kind(i),
						"n": i.url if i.item_type == "URL" else i.target,
						"i": i.get("icon") or None,
						"l": label(i.label),
						"names": label_names(i.label),
					}
					for i in items
					if i.parent == row.name
				],
			}
		)
	return out


# ---------------------------------------------------------------------- arranging the menu

ITEM_FIELDS = ("label", "item_type", "target", "url", "doc_view", "enabled")


@frappe.whitelist()
def menu_for_editing():
	"""Every module and item, as the menu's editor shows them, the hidden ones too (switched off:
	out of the menu for everyone, kept to be shown again): not limited to what the editor may
	open, since the menu is arranged for everyone."""
	frappe.has_permission(MODULE_DT, "write", throw=True)
	rows = frappe.get_all(MODULE_DT, order_by="sequence asc", fields=["name", "label", "icon", "enabled"])
	shown = [f for f in item_fields() if f != "enabled"]
	items = frappe.get_all(
		ITEM_DT,
		filters={"parent": ["in", [r.name for r in rows] or [""]], "parenttype": MODULE_DT},
		fields=["name", "parent", "enabled", *shown],
		order_by="idx asc",
	)
	icons = (frappe.get_meta(MODULE_DT).get_field("icon").options or "").split("\n")
	return {
		"icons": [i for i in icons if i],
		# whether an item can be given its own icon on this site yet
		"item_icons": has_item_icons(),
		"modules": [
			{
				"key": row.name,
				"label": label(row.label),
				"icon": row.icon,
				"hidden": not row.enabled,
				# as stored, for editing: the label is the English source, shown translated
				"raw": {"label": row.label, "icon": row.icon},
				"items": [
					{
						"row": i.name,
						"l": label(i.label) or _(i.target or i.url or ""),
						"t": item_kind(i),
						"hidden": not i.enabled,
						"raw": {f: i.get(f) for f in shown},
					}
					for i in items
					if i.parent == row.name
				],
			}
			for row in rows
		],
	}


@frappe.whitelist()
def save_menu(menu, removed=None):
	"""The menu as arranged: modules in this order, each with its items in this order; an item may
	have moved from another module, be new, or carry changes; a module may be new or renamed. A
	module or item may be hidden: switched off, out of the menu for everyone, and shown again
	from the editor or its module's settings. A removed item is deleted."""
	frappe.has_permission(MODULE_DT, "write", throw=True)
	menu = frappe.parse_json(menu) or []
	removed = set(frappe.parse_json(removed) or [])
	docs = {name: frappe.get_doc(MODULE_DT, name) for name in frappe.get_all(MODULE_DT, pluck="name")}
	rows = {row.name: row for doc in docs.values() for row in doc.items}
	listed = {item["row"] for entry in menu for item in entry.get("items") or [] if item.get("row")}
	fields = item_fields()

	plan = []
	for index, entry in enumerate(menu):
		renamed = False
		if entry.get("key"):
			doc = docs.get(entry["key"])
			if not doc:
				frappe.throw(_("Module {0} no longer exists. Reload the page.").format(entry["key"]))
			if entry.get("changes"):
				fresh = new_module(entry["changes"], check_only=True)
				renamed = (fresh["label"], fresh["icon"]) != (doc.label, doc.icon)
				doc.label, doc.icon = fresh["label"], fresh["icon"]
		else:
			doc = new_module(entry.get("new") or {})
		enabled = 0 if entry.get("hidden") else 1
		toggled = doc.enabled != enabled
		doc.enabled = enabled
		items = []
		for item in entry.get("items") or []:
			if item.get("row"):
				if item["row"] in rows:
					kept = {field: rows[item["row"]].get(field) for field in fields}
					if item.get("changes"):
						# the editor does not set an item's rights: they stay while it opens the same document
						fresh_item = new_item(item["changes"])
						if "rights" in kept and (fresh_item.get("item_type"), fresh_item.get("target")) == (
							kept.get("item_type"), kept.get("target")
						):
							fresh_item["rights"] = kept["rights"]
						kept = fresh_item
					items.append(dict(kept, enabled=0 if item.get("hidden") else 1))
			else:
				items.append(dict(new_item(item), enabled=0 if item.get("hidden") else 1))
		# what the editor did not show stays, after the listed items: any added since the editor
		# opened; a removed one goes
		for row in [] if doc.is_new() else doc.items:
			if row.name in listed or row.name in removed:
				continue
			items.append({field: row.get(field) for field in fields})
		plan.append((doc, (index + 1) * 10, items, renamed or toggled))

	changed = []
	for doc, sequence, items, touched in plan:
		before = [] if doc.is_new() else [tuple(row.get(f) or None for f in fields) for row in doc.items]
		after = [tuple(item.get(f) or None for f in fields) for item in items]
		if doc.is_new() or touched or before != after:
			fresh = doc.is_new()
			doc.sequence = sequence
			doc.set("items", [])
			for item in items:
				doc.append("items", item)
			doc.flags.roles_in_background = True
			doc.save()
			# a module's roles follow its items; a renamed or hidden module's are as they were
			if fresh or before != after:
				changed.append(doc.name)
		elif doc.sequence != sequence:
			frappe.db.set_value(MODULE_DT, doc.name, "sequence", sequence, update_modified=False)
	# the roles of a module whose items changed get what those items need, as saving it from its
	# form does; it takes seconds a module, so it runs after this save, in the background
	if changed:
		frappe.enqueue(
			"advanced_workspace.access.apply_modules", names=changed, queue="short", enqueue_after_commit=True
		)
	return visible_modules()


@frappe.whitelist()
@frappe.validate_and_sanitize_search_inputs
def menu_targets(doctype, txt, searchfield, start, page_len, filters):
	"""What a menu item can open, for its Link To: document types that open by themselves (not
	child tables or virtual ones), reports in use and pages, found by their name in English or in
	the user's language, whole and leading matches first. Frappe's own search looks in a
	DocType's module too, so typing part of a module's name listed every DocType in it."""
	txt = (txt or "").strip().lower()
	if doctype == "DocType":
		rows = frappe.get_all("DocType", filters={"istable": 0, "is_virtual": 0}, fields=["name", "module"])
		found = [(r.name, _(r.name), _(r.module)) for r in rows]
	elif doctype == "Report":
		rows = frappe.get_all("Report", filters={"disabled": 0}, fields=["name", "ref_doctype"])
		found = [(r.name, _(r.name), _(r.ref_doctype) if r.ref_doctype else "") for r in rows]
	elif doctype == "Page":
		rows = frappe.get_all("Page", fields=["name", "title"])
		found = [(r.name, _(r.title or r.name), "") for r in rows]
	else:
		return []
	if txt:
		found = [r for r in found if txt in r[0].lower() or txt in r[1].lower()]

	def rank(row):
		names = (row[0].lower(), row[1].lower())
		return 0 if txt in names else 1 if any(n.startswith(txt) for n in names) else 2

	found.sort(key=lambda r: (rank(r), r[1]))
	start, page_len = int(start or 0), int(page_len or 20)
	# Frappe shows the name in the user's language; under it, the module or the report's document
	return [[name, detail] for name, _shown, detail in found[start : start + page_len]]


def new_module(spec, check_only=False):
	"""A new module from its name and icon; with check_only, just the checked name and icon, for
	renaming one that exists."""
	if not check_only:
		frappe.has_permission(MODULE_DT, "create", throw=True)
	title = (spec.get("label") or "").strip()
	if not title:
		frappe.throw(_("A module needs a name."))
	icons = (frappe.get_meta(MODULE_DT).get_field("icon").options or "").split("\n")
	if check_only:
		return {"label": title, "icon": spec.get("icon") if spec.get("icon") in icons else "box"}
	key = frappe.scrub(title) if title.isascii() else f"module_{frappe.generate_hash(length=6)}"
	base, n = key, 2
	while frappe.db.exists(MODULE_DT, key):
		key, n = f"{base}_{n}", n + 1
	return frappe.get_doc(
		{
			"doctype": MODULE_DT,
			"module_key": key,
			"label": title,
			"icon": spec.get("icon") if spec.get("icon") in icons else "box",
			"enabled": 1,
		}
	)


def new_item(spec):
	kind = spec.get("item_type")
	if kind not in ITEM_TYPES:
		frappe.throw(_("Unknown item type: {0}").format(kind))
	if kind == "URL":
		url = (spec.get("url") or "").strip()
		if not url:
			frappe.throw(_("A link item needs its URL."))
		return {"label": (spec.get("label") or url).strip(), "item_type": kind, "url": url, "enabled": 1, **item_icon(spec)}
	target = spec.get("target")
	if not target or not frappe.db.exists(kind, target):
		frappe.throw(_("{0} {1} does not exist.").format(_(kind), target or ""))
	view = spec.get("doc_view") if kind == "DocType" and spec.get("doc_view") in ("List", "Tree") else None
	return {
		"label": (spec.get("label") or target).strip(),
		"item_type": kind,
		"target": target,
		"doc_view": view,
		"enabled": 1,
		**item_icon(spec),
	}


def item_icon(spec):
	"""The icon chosen for an item, if it is one of the menu's icons; empty, it shows the icon of what
	it opens."""
	if not has_item_icons():
		return {}
	icons = (frappe.get_meta(ITEM_DT).get_field("icon").options or "").split("\n")
	return {"icon": spec.get("icon") if spec.get("icon") in icons and spec.get("icon") else None}


def can_read(doctype):
	return bool(doctype) and bool(frappe.db.exists("DocType", doctype)) and frappe.has_permission(doctype, "read")


def can_run(report):
	return bool(frappe.db.exists("Report", report)) and frappe.get_doc("Report", report).is_permitted()


def can_open_page(page):
	return bool(frappe.db.exists("Page", page)) and frappe.get_doc("Page", page).is_permitted()


def allowed_item(item):
	if item["t"] == "url":
		return True
	if item["t"] == "page":
		return can_open_page(item["n"])
	return can_run(item["n"]) if item["t"] == "rp" else can_read(item["n"])


def holds_module(module, roles):
	if frappe.session.user == "Administrator" or "System Manager" in roles:
		return True
	return any(name in roles for name in module["roles"])


def visible_modules():
	roles = set(frappe.get_roles())
	out = []
	for module in load_modules():
		if not holds_module(module, roles):
			continue
		items = [item for item in module["items"] if allowed_item(item)]
		if not items:
			continue
		if module["direct"]:
			out.append(
				{
					"key": module["key"],
					"label": module["label"],
					"names": module["names"],
					"icon": module["icon"],
					"link": items[0],
					"items": [],
				}
			)
		else:
			out.append(
				{
					"key": module["key"],
					"label": module["label"],
					"names": module["names"],
					"icon": module["icon"],
					"items": items,
					"n": len(module["kpis"]),
				}
			)
	return out


def companies():
	# a site without ERPNext has no companies, and a user who cannot read them still gets the
	# menu: both without the company picker
	if not frappe.db.exists("DocType", "Company") or not frappe.has_permission("Company", "read"):
		return []
	return frappe.get_list("Company", pluck="name", order_by="name asc", limit_page_length=50)


def pick_company(wanted):
	names = companies()
	if wanted and wanted in names:
		return wanted
	return names[0] if names else None


# ---------------------------------------------------------------------- figures


class Period:
	"""The dates the module's figures cover: from the start of the year to today unless the user
	chose others. `before` is the period of the same length just ahead of it, to compare with."""

	LONGEST = 3660  # days: ten years is the most one request reads

	def __init__(self, from_date=None, to_date=None):
		today = getdate(nowdate())
		self.end = getdate(to_date) if to_date else today
		self.start = getdate(from_date) if from_date else self.end.replace(month=1, day=1)
		if self.start > self.end:
			self.start, self.end = self.end, self.start
		if (self.end - self.start).days > self.LONGEST:
			frappe.throw(_("Choose a period of ten years or less."))
		days = (self.end - self.start).days + 1
		self.before_end = add_days(self.start, -1)
		self.before_start = add_days(self.start, -days)
		self.months = last_months(self.end)

	def bounds(self, doctype, field, start=None, end=None):
		"""The period for a field: whole days when the field holds a time too."""
		start, end = str(start or self.start), str(end or self.end)
		if field in ("creation", "modified") or frappe.get_meta(doctype).get_field(field) and frappe.get_meta(doctype).get_field(field).fieldtype == "Datetime":
			return f"{start} 00:00:00", f"{end} 23:59:59.999999"
		return start, end

	def as_dict(self):
		return {"from": str(self.start), "to": str(self.end)}


def module_figures(key, company, part=None, from_date=None, to_date=None, fresh=None):
	"""part="lists": the documents and recent activity, which come back at once;
	part="kpis": the set statistics, which can take seconds on a large ledger. Both cover the
	period chosen (from_date, to_date), the year to date by default."""
	roles = set(frappe.get_roles())
	module = next((row for row in load_modules() if row["key"] == key), None)
	if not module or not holds_module(module, roles):
		frappe.throw(_("Unknown module"), frappe.PermissionError)
	company = pick_company(company)
	period = Period(from_date, to_date)
	figures = Figures(company, period, fresh=bool(int(fresh or 0)))
	out = {
		"period": period.as_dict(),
		"company": company,
		"currency": frappe.db.get_value("Company", company, "default_currency") if company else None,
	}
	if part in (None, "kpis"):
		out["kpis"] = [card for card in (figures.kpi(spec) for spec in module["kpis"]) if card]
	if part in (None, "lists"):
		out["docs"] = figures.documents(module)
		out["queue"] = figures.queue(module, out["docs"])
		out["recent"] = figures.recent(module)
	return out


class Figures:
	# What the ledger sums come to is kept this long for each company and period: on a large ledger
	# they take half a minute, and every visit to a module home asked again. Refresh reads afresh.
	LEDGER_SECONDS = 600

	def __init__(self, company, period=None, fresh=False):
		self.company = company
		self.period = period or Period()
		self.fresh = fresh
		self._ledger = None

	def kept(self, name, make):
		key = f"advanced_workspace:{name}:{self.company}"
		if not self.fresh:
			saved = frappe.cache.get_value(key)
			if saved is not None:
				return saved
		value = make()
		frappe.cache.set_value(key, value, expires_in_sec=self.LEDGER_SECONDS)
		return value

	DATE_FIELDS = ("posting_date", "transaction_date", "date")

	def date_field(self, doctype):
		"""The day a document belongs to, as Frappe's Dashboard Chart has its `based_on`: a card's own
		date when it names one, otherwise its document's posting or transaction date, otherwise the
		day it was made. So the period applies to every card, not only those that name a date."""
		meta = frappe.get_meta(doctype)
		for field in self.DATE_FIELDS:
			df = meta.get_field(field)
			if df and df.fieldtype in ("Date", "Datetime"):
				return field
		return "creation"

	def dated(self, spec):
		return spec if spec.get("d") else {**spec, "d": self.date_field(spec["dt"])}

	def measure(self, spec, start, end):
		doctype = spec["dt"]
		filters = conditions(spec)
		if self.company and frappe.get_meta(doctype).has_field("company"):
			filters.append([doctype, "company", "=", self.company])
		if spec.get("d") and start:
			filters.append([doctype, spec["d"], "between", list(self.period.bounds(doctype, spec["d"], start, end))])
		if spec.get("f"):
			rows = frappe.get_list(doctype, filters=filters, fields=[{"SUM": spec["f"], "as": "v"}])
		else:
			rows = frappe.get_list(doctype, filters=filters, fields=[{"COUNT": "name", "as": "v"}])
		return flt(rows[0].get("v")) if rows else 0

	def ledger(self):
		# One grouped read serves every card: the ledger runs to hundreds of thousands
		# of rows, and a query per figure took over a minute.
		if self._ledger is not None:
			return self._ledger
		first = f"{self.period.months[0][0]}-{self.period.months[0][1]:02d}-01"
		self._ledger = self.kept(f"ledger:{first}:{self.period.end}", self.read_ledger)
		return self._ledger

	def read_ledger(self):
		roots, cash = {}, []
		for row in frappe.get_all(
			"Account", filters={"company": self.company, "is_group": 0}, fields=["name", "root_type", "account_type"]
		):
			roots[row.name] = row.root_type
			if row.account_type in ("Bank", "Cash"):
				cash.append(row.name)
		first = f"{self.period.months[0][0]}-{self.period.months[0][1]:02d}-01"
		months = {}
		if frappe.db.db_type == "sqlite":
			hint, y_of, m_of = "", "cast(strftime('%%Y', posting_date) as integer)", "cast(strftime('%%m', posting_date) as integer)"
		else:
			hint, y_of, m_of = " force index (posting_date_company_index)", "year(posting_date)", "month(posting_date)"
		for account, y, m, value in frappe.db.sql(
			f"""select account, {y_of}, {m_of}, sum(credit - debit)
			from `tabGL Entry`{hint}
			where company = %s and is_cancelled = 0 and posting_date between %s and %s
				and voucher_type != 'Period Closing Voucher'
			group by account, {y_of}, {m_of}""",
			(self.company, first, str(self.period.end)),
		):
			root = roots.get(account)
			if root in ("Income", "Expense"):
				months[(int(y), int(m), root)] = months.get((int(y), int(m), root), 0) + flt(value)
		balance = 0
		if cash:
			balance = flt(
				frappe.db.sql(
					"""select sum(debit - credit) from `tabGL Entry`
					where account in %(names)s and is_cancelled = 0 and posting_date <= %(end)s""",
					{"names": cash, "end": str(self.period.end)},
				)[0][0]
			)
		# months as "year-month-root" keys: the cache keeps JSON, which has no tuple keys
		return {"months": {f"{y}-{m}-{r}": v for (y, m, r), v in months.items()}, "cash": balance, "roots": roots}

	def gl_between(self, root, start, end):
		"""Income, expense or their difference between two days: the cards cover whole days,
		which the monthly sums cannot."""
		key = (str(start), str(end))
		self._between = getattr(self, "_between", {})
		if key not in self._between:
			self._between[key] = self.kept(f"between:{key[0]}:{key[1]}", lambda: self.read_between(*key))
		totals = self._between[key]
		income, expense = totals["Income"], -totals["Expense"]
		return {"Income": income, "Expense": expense}.get(root, income - expense)

	def read_between(self, start, end):
		"""One read for every card of the period, through the index the monthly sums use: a read per
		card without it took minutes on a large ledger. A year's closing entry moves its income and
		expense to equity; left in, a closed period shows nothing (ERPNext's Profit and Loss leaves
		it out too)."""
		roots = self.ledger()["roots"]
		hint = "" if frappe.db.db_type == "sqlite" else " force index (posting_date_company_index)"
		totals = {"Income": 0, "Expense": 0}
		for account, value in frappe.db.sql(
			f"""select account, sum(credit - debit) from `tabGL Entry`{hint}
			where company = %s and is_cancelled = 0 and posting_date between %s and %s
				and voucher_type != 'Period Closing Voucher'
			group by account""",
			(self.company, start, end),
		):
			if roots.get(account) in totals:
				totals[roots[account]] += flt(value)
		return totals

	def gl_value(self, root, periods):
		if root == "Cash":
			return self.ledger()["cash"]
		months = self.ledger()["months"]
		income = sum(months.get(f"{y}-{m}-Income", 0) for y, m in periods)
		expense = -sum(months.get(f"{y}-{m}-Expense", 0) for y, m in periods)
		if root == "Income":
			return income
		if root == "Expense":
			return expense
		return income - expense

	def kpi(self, spec):
		"""A figure for the period, its last month against the one before, and the twelve months
		up to its end. Its route opens the list or report behind it with the same conditions."""
		period = self.period
		months = period.months
		this, before = months[-1], months[-2]
		start, end = str(period.start), str(period.end)
		money = spec["k"] != "count"
		if spec["k"] == "gl":
			if not can_read("GL Entry") or not self.company:
				return None
			if spec["root"] == "Cash":
				route = ["query-report", "General Ledger", {"company": self.company, "from_date": start, "to_date": end}]
				return card(spec, self.gl_value("Cash", []), money, None, None, route)
			route = [
				"query-report",
				"Profit and Loss Statement",
				{
					"company": self.company,
					"filter_based_on": "Date Range",
					"period_start_date": start,
					"period_end_date": end,
					"periodicity": "Monthly",
				},
			]
			value = self.gl_between(spec["root"], start, end)
			series = [self.gl_value(spec["root"], [month]) for month in months]
			return card(spec, value, money, series[-1], series[-2], route, series)
		if not can_read(spec["dt"]):
			return None
		spec = self.dated(spec)
		route = ["List", spec["dt"], self.list_filters(spec, start, end)]
		by_month = self.monthly(spec, months[0], period.end)
		series = [by_month.get(month, 0) for month in months]
		value = self.measure(spec, start, end)
		return card(spec, value, money, by_month.get(this, 0), by_month.get(before, 0), route, series)

	def list_filters(self, spec, start, end):
		"""What the list behind a card shows: the card's own conditions, the company,
		and the period when the card is dated."""
		filters = {}
		for doctype, field, operator, value in conditions(spec):
			key = field if doctype == spec["dt"] else f"{doctype}.{field}"
			filters[key] = value if operator == "=" else [operator, value]
		if self.company and frappe.get_meta(spec["dt"]).has_field("company"):
			filters["company"] = self.company
		if spec.get("d"):
			filters[spec["d"]] = ["Between", [start, end]]
		return filters

	def monthly(self, spec, first, today):
		"""Sum or count per month from the first month on, in one grouped read that
		keeps the user's permissions."""
		doctype = spec["dt"]
		filters = conditions(spec)
		if self.company and frappe.get_meta(doctype).has_field("company"):
			filters.append([doctype, "company", "=", self.company])
		value = {"SUM": spec["f"], "as": "v"} if spec.get("f") else {"COUNT": "name", "as": "v"}
		if _query_has_function("YEAR"):
			rows = frappe.get_list(
				doctype,
				filters=[*filters, [doctype, spec["d"], "between", list(self.period.bounds(doctype, spec["d"], f"{first[0]}-{first[1]:02d}-01", today))]],
				fields=[{"YEAR": spec["d"], "as": "y"}, {"MONTH": spec["d"], "as": "m"}, value],
				group_by="y, m",
				order_by="y asc, m asc",
			)
			return {(int(row.y), int(row.m)): flt(row.v) for row in rows}
		# Frappe before 16.5x has no YEAR in its query builder: one MONTH-grouped read per
		# calendar year of the range (two at most for the twelve months the home shows)
		out = {}
		for year in range(first[0], today.year + 1):
			start = f"{first[0]}-{first[1]:02d}-01" if year == first[0] else f"{year}-01-01"
			end = str(today) if year == today.year else f"{year}-12-31"
			rows = frappe.get_list(
				doctype,
				filters=[*filters, [doctype, spec["d"], "between", list(self.period.bounds(doctype, spec["d"], start, end))]],
				fields=[{"MONTH": spec["d"], "as": "m"}, value],
				group_by="m",
				order_by="m asc",
			)
			out.update({(year, int(row.m)): flt(row.v) for row in rows})
		return out

	def doctypes(self, module):
		"""The module's own documents this user can read, once each, in menu order."""
		seen = []
		for item in module.get("items", []):
			doctype = item["n"]
			if item["t"] != "dt" or doctype in seen or not can_read(doctype):
				continue
			meta = frappe.get_meta(doctype)
			if meta.issingle or meta.istable:
				continue
			seen.append(doctype)
		return seen

	def documents(self, module):
		"""Per document: how many belong to the period (by its date, see date_field) and in the one of the same length before
		it, drafts waiting, and whether this user may make one. Every module has these."""
		period = self.period
		out = {}
		for doctype in self.doctypes(module):
			made = {"dt": doctype, "d": self.date_field(doctype), "w": {}}
			row = {
				"cur": int(self.measure(made, period.start, period.end)),
				"prev": int(self.measure(made, period.before_start, period.before_end)),
				"drafts": 0,
				"new": 1 if frappe.has_permission(doctype, "create") else 0,
			}
			if frappe.get_meta(doctype).is_submittable:
				row["drafts"] = int(self.measure({**made, "w": {"docstatus": 0}}, period.start, period.end))
			out[doctype] = row
		return out

	def queue(self, module, docs):
		"""What waits for someone among the period's documents: invoices past their due date, those
		due within a week, and drafts awaiting approval."""
		today = nowdate()
		week = add_days(today, 7)
		late, soon, drafts = [], [], []
		for doctype in self.doctypes(module):
			meta = frappe.get_meta(doctype)
			day = self.date_field(doctype)
			# the list behind a note shows the same documents: the period's
			within = {day: ["Between", [str(self.period.start), str(self.period.end)]]}
			if self.company and meta.has_field("company"):
				within["company"] = self.company
			if docs.get(doctype, {}).get("drafts"):
				drafts.append({"k": "draft", "dt": doctype, "c": docs[doctype]["drafts"], "f": within})
			if not (meta.is_submittable and meta.has_field("outstanding_amount") and meta.has_field("due_date")):
				continue
			base = {"docstatus": 1, "outstanding_amount": [">", 0]}
			if self.company and meta.has_field("company"):
				base["company"] = self.company
			base[day] = ["between", list(self.period.bounds(doctype, day))]
			for bucket, kind, due in ((late, "late", ["<", today]), (soon, "soon", ["between", [today, week]])):
				row = frappe.get_list(
					doctype,
					filters={**base, "due_date": due},
					fields=[{"COUNT": "name", "as": "c"}, {"SUM": "outstanding_amount", "as": "v"}],
				)
				if row and row[0].c:
					bucket.append({"k": kind, "dt": doctype, "c": int(row[0].c), "v": flt(row[0].v), "today": today, "week": week, "f": within})
		return late + soon + drafts

	def recent(self, module, limit=10):
		"""The latest documents of the module made in the period, newest first. By creation, which
		every table indexes: sorting a large one by its last change took seconds."""
		rows = []
		for doctype in self.doctypes(module):
			meta = frappe.get_meta(doctype)
			title = meta.title_field if meta.title_field and meta.has_field(meta.title_field) else None
			party = next(
				(f for f in (title, "customer_name", "supplier_name", "party_name", "employee_name", "title") if f and meta.has_field(f)),
				None,
			)
			amount = next(
				(f for f in ("grand_total", "paid_amount", "total_debit", "total_amount") if meta.has_field(f)), None
			)
			extra = [f for f in (party, amount, "currency", "status", "payment_type", "is_return") if f and meta.has_field(f)]
			fields = ["name", "creation", "modified", "docstatus", *dict.fromkeys(extra)]
			filters = {"company": self.company} if self.company and meta.has_field("company") else {}
			filters["creation"] = ["between", list(self.period.bounds(doctype, "creation"))]
			for row in frappe.get_list(
				doctype, filters=filters, fields=fields, order_by="creation desc", limit_page_length=6
			):
				rows.append(
					{
						"dt": doctype,
						"name": row.name,
						"title": row.get(title) if title else None,
						"party": row.get(party) if party else None,
						"amount": flt(row.get(amount)) if amount else None,
						"currency": row.get("currency") or None,
						"status": row.get("status") or None,
						"created": str(row.creation),
						"modified": str(row.modified),
						"ds": row.docstatus,
						"sub": 1 if meta.is_submittable else 0,
						"flow": flow(row),
					}
				)
		rows.sort(key=lambda row: row["created"], reverse=True)
		return rows[:limit]


def conditions(spec):
	"""A statistic's own filters as Frappe's [doctype, field, condition, value] list. They are
	saved that way by the filter editor; older ones were an object, {"field": value} or
	{"field": [condition, value]}, and still read the same."""
	saved = spec.get("w") or []
	doctype = spec["dt"]
	if isinstance(saved, dict):
		return [
			[doctype, field, value[0], value[1]]
			if isinstance(value, list | tuple) and len(value) == 2 and isinstance(value[0], str)
			else [doctype, field, "=", value]
			for field, value in saved.items()
		]
	out = []
	for row in saved:
		if isinstance(row, list | tuple) and len(row) >= 4:
			out.append(list(row[:4]))
		elif isinstance(row, list | tuple) and len(row) == 3:
			out.append([doctype, *row])
	return out


def flow(row):
	"""Which way a document moves money, for its sign and colour: in, out, back or none."""
	if row.get("is_return"):
		return "back"
	kind = row.get("payment_type")
	if kind == "Receive":
		return "in"
	if kind == "Pay":
		return "out"
	return None


def last_months(today):
	"""The last twelve (year, month) pairs, oldest first, ending with this month."""
	out, year, month = [], today.year, today.month
	for _ in range(12):
		out.append((year, month))
		year, month = (year, month - 1) if month > 1 else (year - 1, 12)
	return out[::-1]


def card(spec, value, money, current, previous, route, series=None):
	return {
		"series": series,
		"l": spec["l"],
		"v": value,
		"m": 1 if money else 0,
		"cur": current,
		"prev": previous,
		"delta": None if current is None else change(current, previous),
		"route": route,
	}


def change(current, previous):
	if not previous:
		return None
	return round((current - previous) / abs(previous) * 100)
