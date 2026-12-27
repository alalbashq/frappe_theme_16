// Loaded on every Desk page. The server decides at boot who gets the workspace design:
// the workspace role and a module to see. Everyone else keeps Frappe's own Desk.
import { mount } from "./advanced_workspace/shell";
import { applyBrand } from "./advanced_workspace/brand";
import { setupFormPrint } from "./advanced_workspace/form_print";

const on = () => Boolean(frappe.boot && frappe.boot.advanced_workspace);

applyBrand();

// Before the router starts, so Frappe's own desktop never flashes on /desk.
(function () {
	const path = window.location.pathname.replace(/\/$/, "");
	if (path === "/desk" && on()) {
		window.history.replaceState(null, "", "/desk/advanced-workspace");
	}
})();

// Every Desk user: a Print button next to "..." on narrow screens
setupFormPrint();

$(document).on("app_ready", () => {
	setupFormPrint();
	if (on()) mount();
});
