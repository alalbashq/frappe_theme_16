// A visible Print button on narrow screens.
// Frappe 16 puts the form's print icon in the sidebar, which is hidden below the lg breakpoint
// (992px); there Print is only an item inside the "..." menu. This adds a printer button next to
// the "..." button for those widths (hidden-xl hides it from lg up, where the sidebar icon shows).
export function setupFormPrint() {
	const Toolbar = frappe.ui.form && frappe.ui.form.Toolbar;
	if (!Toolbar || Toolbar.prototype.__awPrint) return;
	Toolbar.prototype.__awPrint = true;

	const addPrint = Toolbar.prototype.add_print;
	Toolbar.prototype.add_print = function () {
		addPrint.apply(this, arguments);
		const actions = this.page.page_actions && this.page.page_actions.find(".standard-actions");
		if (!actions || !actions.length) return;
		actions.find(".aw-print-btn").remove();
		if (!frappe.model.can_print_doc(this.frm) || this.frm.is_new()) return;

		const label = __("Print");
		const button = $(`
			<button type="button" class="btn btn-default icon-btn aw-print-btn hidden-xl"
				title="${label}" aria-label="${label}">
				${frappe.utils.icon("printer", "sm")}
			</button>
		`).on("click", () => this.frm.print_doc());
		const menu = actions.find(".menu-btn-group");
		menu.length ? button.insertBefore(menu) : button.prependTo(actions);
	};
}
