frappe.ui.form.on("Sales Order", {
	refresh(frm) {
		// Hide standard fields not needed for tailoring
		frm.toggle_display("po_no", false);
		frm.toggle_display("po_date", false);
		frm.toggle_display("order_type", false);
		frm.toggle_display("accounting_dimensions_section", false);
		frm.toggle_display("currency_and_price_list", false);

		// Show phone number below customer field
		if (frm.doc.customer_phone) {
			$(frm.fields_dict.customer_phone.wrapper).find(".like-disabled-input, .control-value").css({
				"font-weight": "600",
				"color": "#2563EB",
			});
		}

		// Phone-first customer entry (ENFA-782): search / create customer by phone
		setup_phone_customer_search(frm);

		// Relocate selling_price_list above items table
		if (frm.fields_dict.selling_price_list && frm.fields_dict.items) {
			var $pl = $(frm.fields_dict.selling_price_list.wrapper);
			var $items = $(frm.fields_dict.items.wrapper);
			if (!$pl.closest(".price-list-relocated").length) {
				var $wrap = $('<div class="price-list-relocated" style="margin-bottom:10px;"></div>');
				$pl.detach().appendTo($wrap);
				$items.before($wrap);
				$pl.show();
			}
		}

		// Color indicator for stitching status
		const colors = {
			Order: "blue",
			Measurement: "purple",
			"Job Order": "orange",
			Processing: "yellow",
			"Process Completed": "light-blue",
			"Ready for Delivery": "green",
			Delivered: "darkgrey",
		};
		if (frm.doc.stitching_status) {
			let indicator_label = frm.doc.stitching_status;
			if (frm.doc.return_reason && ["Job Order", "Processing"].includes(frm.doc.stitching_status)) {
				indicator_label = frm.doc.stitching_status + " (Returned)";
			}
			frm.page.set_indicator(indicator_label, colors[frm.doc.stitching_status] || "gray");
		}

		// Prominent banner for rework reason (visible to manufacturing/stitching staff)
		if (frm.doc.return_reason && ["Job Order", "Processing"].includes(frm.doc.stitching_status)) {
			frm.dashboard.set_headline_alert(
				`<div style="padding:8px 4px;">
					⚠️ <strong>${__("Rework Needed")}:</strong> ${frappe.utils.escape_html(frm.doc.return_reason)}
				</div>`,
				"orange"
			);
		}

		// Remove unwanted Create options added by ERPNext core
		if (frm.doc.docstatus === 1) {
			setTimeout(() => {
				const unwanted = [
					"Pick List", "Work Order", "Material Request",
					"Request for Raw Materials", "Purchase Order", "Project",
				];
				unwanted.forEach((label) => {
					frm.page.remove_inner_button(__(label), __("Create"));
				});
			}, 500);
		}

		// Submitted SO actions
		if (frm.doc.docstatus === 1) {
			// Add Measurement button
			frm.add_custom_button(__("Add Measurement"), () => {
				show_measurement_dialog(frm);
			}, __("Measurements"));

			// View Measurement button — jump straight to the measurement(s) for this order
			frm.add_custom_button(__("View Measurement"), () => {
				frappe.call({
					method: "frappe.client.get_list",
					args: {
						doctype: "Tailoring Measurement",
						filters: { sales_order: frm.doc.name },
						fields: ["name"],
						order_by: "creation desc",
					},
					callback(r) {
						const rows = r.message || [];
						if (rows.length === 0) {
							frappe.msgprint(__("No measurement has been recorded for this order yet."));
						} else if (rows.length === 1) {
							frappe.set_route("Form", "Tailoring Measurement", rows[0].name);
						} else {
							frappe.set_route("List", "Tailoring Measurement", { sales_order: frm.doc.name });
						}
					}
				});
			}, __("Measurements"));

			// Show measurement count and calculate profit/loss
			frappe.call({
				method: "desert_stom.api.get_so_stats",
				args: { so_name: frm.doc.name },
				async: false,
				callback(r) {
					if (r.message) {
						const s = r.message;
						// Update doc values (already persisted by API)
						frm.doc.measurement_count = s.measurement_count;
						frm.doc.item_cost = s.item_cost;
						frm.doc.stitching_cost = s.stitching_cost;
						frm.doc.total_cost = s.total_cost;
						frm.doc.revenue = s.revenue;
						frm.doc.estimated_profit = s.estimated_profit;
						frm.refresh_fields();
						// Clear dirty state (values already persisted by API)
						frm.doc.__unsaved = 0;
						frm.page.clear_indicator();
						// Restore stitching status indicator
						if (frm.doc.stitching_status) {
							let indicator_label = frm.doc.stitching_status;
							if (frm.doc.return_reason && ["Job Order", "Processing"].includes(frm.doc.stitching_status)) {
								indicator_label = frm.doc.stitching_status + " (Returned)";
							}
							frm.page.set_indicator(indicator_label, colors[frm.doc.stitching_status] || "gray");
						}

						// Color the profit field green/red
						setTimeout(() => {
							if (frm.fields_dict.estimated_profit) {
								$(frm.fields_dict.estimated_profit.wrapper)
									.find(".like-disabled-input, .control-value")
									.css({
										"font-weight": "700",
										"font-size": "14px",
										"color": s.estimated_profit >= 0 ? "#10B981" : "#EF4444",
									});
							}
						}, 300);
					}
				},
			});

			// Status transition buttons based on current status
			var st = frm.doc.stitching_status;

			// Manual status buttons (Processing, Process Completed, Ready for Delivery are manual)
			if (st === "Job Order") {
				frm.add_custom_button(__("Processing"), () => {
					update_stitching_status(frm, "Processing");
				}, __("Status"));
			}
			if (st === "Processing") {
				frm.add_custom_button(__("Process Completed"), () => {
					update_stitching_status(frm, "Process Completed");
				}, __("Status"));
			}
			if (st === "Process Completed") {
				frm.add_custom_button(__("Ready for Delivery"), () => {
					update_stitching_status(frm, "Ready for Delivery", true);
				}, __("Status"));
			}
			if (st === "Ready for Delivery") {
				frm.add_custom_button(__("Return Job Order"), () => {
					show_return_to_job_order_dialog(frm);
				}, __("Status"));
			}

			// Collect Advance button (before Job Order)
			if (["Order", "Measurement"].includes(st)) {
				frm.add_custom_button(__("Collect Advance"), () => {
					show_advance_dialog(frm);
				}, __("Payments"));
			}

			// Complete Order button (only when Ready for Delivery)
			// Manufacturing User (without a higher sales/admin role) can take an
			// order up to Ready for Delivery, but cannot finalize/deliver it.
			const is_manufacturing_only = frappe.user.has_role("Manufacturing User")
				&& !frappe.user.has_role("Sales Manager")
				&& !frappe.user.has_role("System Manager");
			if (st === "Ready for Delivery" && !is_manufacturing_only) {
				frm.add_custom_button(__("Complete Order"), () => {
					show_completion_dialog(frm);
				});
				frm.$wrapper
					.find(".btn-custom[data-label='Complete%20Order']")
					.addClass("btn-primary");
			}

			// Return button (only when Delivered and has Sales Invoice)
			if (st === "Delivered") {
				frm.add_custom_button(__("Sales Return"), () => {
					show_return_dialog(frm);
				});
			}
		}
	},
});


function show_measurement_dialog(frm) {
	// Build item checkbox fields — each SO row gets its own checkbox
	// even if the same item_code appears multiple times
	const item_fields = (frm.doc.items || []).map((item, idx) => ({
		fieldname: `item_${idx}`,
		fieldtype: "Check",
		label: `Row ${idx + 1}: ${item.item_code} — ${item.item_name || ""} (Qty: ${item.qty})`,
		default: 1,
	}));

	const d = new frappe.ui.Dialog({
		title: __("Create Measurement"),
		fields: [
			{
				fieldname: "items_section",
				fieldtype: "Section Break",
				label: __("Select Items for this Measurement"),
			},
			...item_fields,
			{
				fieldname: "previous_section",
				fieldtype: "Section Break",
				label: __("Previous Measurements"),
			},
			{
				fieldname: "copy_previous",
				fieldtype: "Check",
				label: __("Copy from selected measurement below"),
				default: 0,
			},
			{
				fieldname: "previous_info",
				fieldtype: "HTML",
				options: '<p class="text-muted">Checking for previous measurements...</p>',
			},
		],
		primary_action_label: __("Create Measurement"),
		primary_action(values) {
			// Gather selected items (each SO row separately)
			const selected = [];
			(frm.doc.items || []).forEach((item, idx) => {
				if (values[`item_${idx}`]) {
					selected.push({
						item_code: item.item_code,
						item_name: item.item_name,
						qty: item.qty,
						so_detail: item.name,
					});
				}
			});
			if (!selected.length) {
				frappe.msgprint(__("Please select at least one item"));
				return;
			}

			// Collect previous measurement data if copy was checked
			var prev_data = null;
			if (values.copy_previous && d._previous_measurement) {
				prev_data = d._previous_measurement;
			}

			d.hide();

			// Only pass basic link/routing params via URL (these work reliably)
			frappe.new_doc("Tailoring Measurement", {
				sales_order: frm.doc.name,
				customer: frm.doc.customer,
				phone_no: frm.doc.customer_phone || "",
				promise_date: frm.doc.delivery_date,
				delivery_date: frm.doc.delivery_date,
				custom_branch: frm.doc.custom_branch,
			});

			// After routing, populate child table + copy previous measurements
			var _populate_done = false;
			var _populate = function() {
				if (_populate_done) return;
				if (cur_frm && cur_frm.doctype === "Tailoring Measurement" && cur_frm.is_new()) {
					_populate_done = true;

					// 1. Populate measurement_items child table
					selected.forEach((s) => {
						let row = cur_frm.add_child("measurement_items");
						row.item_code = s.item_code;
						row.item_name = s.item_name;
						row.qty = s.qty;
						row.sales_order_item = s.so_detail;
					});

					// 2. Build cloth_name options first so we can set cloth_name
					//    before copying previous measurements
					var _per_item_fields = [
						"length", "shoulder", "sleeve_length",
						"loose_1", "loose_2", "bottom", "bottom_size",
						"sleeve_loose", "shoulder_alt", "sleeve_alt",
						"collar_style", "collar_type",
						"neck_style", "neck_type",
						"hip", "hip_type", "special_button",
						"custom_stitching_type_", "custom_kally_piece_", "custom_hip_loose_3",
						"custom_sleeve_loose_2", "custom_sleeve_loose_3", "custom_sleeve_loose_3_copy",
						"custom_collar_length", "custom_neck_width",
						"custom_patty_length", "custom_patty_model", "custom_patty_type",
						"custom_front_pocket_line_length", "custom_front_pocket_width",
						"custom_front_pocket_type", "custom_front_pocket_accessories_if_any",
						"custom_side_pocket_line_length_", "custom_side_pocket_length_",
						"custom_side_pocket_type_", "custom_side_pocket_accessories_if_any",
						"custom_pocket_style", "custom_cuff_type", "custom_cuff_length",
					];

					// Build options and auto-select first item
					var _name_count = {};
					selected.forEach((s) => {
						var n = s.item_name || s.item_code;
						_name_count[n] = (_name_count[n] || 0) + 1;
					});
					var _name_seen = {};
					var _options = [""];
					selected.forEach((s) => {
						var n = s.item_name || s.item_code;
						_name_seen[n] = (_name_seen[n] || 0) + 1;
						var label = _name_count[n] > 1 ? n + " #" + _name_seen[n] : n;
						_options.push(label);
					});

					// Set cloth_name to first item
					var first_item = _options[1] || "";
					cur_frm.doc.cloth_name = first_item;

					// 3. Copy previous measurement values
					if (prev_data) {
						// Set values on the form fields
						_per_item_fields.forEach((key) => {
							if (prev_data[key] !== null && prev_data[key] !== undefined && prev_data[key] !== "") {
								cur_frm.doc[key] = prev_data[key];
							}
						});
						// Also copy thobe, delivery_type and garment_type
						if (prev_data.thobe) cur_frm.doc.thobe = prev_data.thobe;
						if (prev_data.delivery_type) cur_frm.doc.delivery_type = prev_data.delivery_type;
						if (prev_data.garment_type) cur_frm.doc.garment_type = prev_data.garment_type;

						// Save into measurements_json so load_from_json won't clear them
						// Store same values for ALL items (customer's measurements apply to all)
						var json_data = {};
						var item_vals = {};
						_per_item_fields.forEach((key) => {
							item_vals[key] = cur_frm.doc[key] || "";
						});
						_options.forEach((opt) => {
							if (opt) json_data[opt] = Object.assign({}, item_vals);
						});
						cur_frm.doc.measurements_json = JSON.stringify(json_data);
					}

					// Set _previous_cloth tracker before refresh
					cur_frm._previous_cloth = first_item;

					cur_frm.refresh_fields();
					// Trigger cloth_name options update after items are populated
					cur_frm.trigger("refresh");
				}
			};

			// Try multiple approaches for reliable first-load
			frappe.after_ajax(() => {
				setTimeout(_populate, 300);
				setTimeout(_populate, 800);
				setTimeout(_populate, 1500);
			});

			// Also listen for page change
			$(document).one("page-change", function() {
				setTimeout(_populate, 500);
			});
		},
	});

	// Fetch full field values for one previous measurement, to use as the copy source
	function _load_copy_source(frm_dialog, name) {
		frappe.call({
			method: "desert_stom.api.get_measurement_details",
			args: { name: name },
			callback(r) {
				frm_dialog._previous_measurement = r.message || null;
			},
		});
	}

	// Show the full measurement history for this customer, latest first,
	// and let the user pick which one to copy from.
	frappe.call({
		method: "desert_stom.api.get_customer_measurement_history",
		args: { customer: frm.doc.customer },
		callback(r) {
			const rows = r.message || [];
			if (!rows.length) {
				d.fields_dict.previous_info.$wrapper.html(
					'<p class="text-muted">No previous measurements found for this customer.</p>',
				);
				d.set_df_property("copy_previous", "hidden", 1);
				return;
			}
			const list_html = rows.map((row, idx) => (
				`<li style="margin-bottom:3px;">
					<label style="font-weight:normal;font-size:12px;">
						<input type="radio" name="copy_source_measurement" value="${row.name}" ${idx === 0 ? "checked" : ""}>
						<a href="/app/tailoring-measurement/${row.name}" target="_blank">${row.name}</a>
						— ${row.measurement_date || __("no date")}
						${row.items ? `— ${row.items}` : ""}
						${row.garment_type ? `(<strong>${row.garment_type}</strong>)` : ""}
					</label>
				</li>`
			)).join("");
			d.fields_dict.previous_info.$wrapper.html(
				`<p class="text-muted" style="font-size:12px;">${__("Measurement history for this customer (latest first)")}:</p>
				<ul style="padding-left:6px;list-style:none;max-height:150px;overflow-y:auto;">${list_html}</ul>`,
			);

			// Default selection: the latest one (first row)
			_load_copy_source(d, rows[0].name);

			d.fields_dict.previous_info.$wrapper.on("change", "input[name='copy_source_measurement']", function() {
				_load_copy_source(d, $(this).val());
			});
		},
	});

	d.show();
}


function show_advance_dialog(frm) {
	const d = new frappe.ui.Dialog({
		title: __("Collect Advance Payment"),
		fields: [
			{
				fieldname: "amount",
				fieldtype: "Currency",
				label: __("Amount"),
				reqd: 1,
			},
			{
				fieldname: "mode_of_payment",
				fieldtype: "Link",
				label: __("Mode of Payment"),
				options: "Mode of Payment",
				reqd: 1,
				default: "Cash",
			},
			{
				fieldname: "reference_no",
				fieldtype: "Data",
				label: __("Reference No"),
			},
		],
		primary_action_label: __("Create Payment"),
		primary_action(values) {
			frappe.call({
				method: "desert_stom.api.create_advance_payment",
				args: {
					so_name: frm.doc.name,
					amount: values.amount,
					mode_of_payment: values.mode_of_payment,
					reference_no: values.reference_no || "",
				},
				callback(r) {
					if (r.message) {
						frappe.show_alert({
							message: __("Payment Entry {0} created", [r.message]),
							indicator: "green",
						});
						d.hide();
						var was_first_advance = frm.doc.stitching_status === "Order" || frm.doc.stitching_status === "Measurement";
						frm.reload_doc().then(() => {
							if (was_first_advance && frm.doc.stitching_status === "Job Order") {
								send_status_whatsapp(frm, "Job Order");
							}
						});
					}
				},
			});
		},
	});
	d.show();
}


function show_completion_dialog(frm) {
	// The Sales Invoice auto-pulls in ANY unallocated advance the customer
	// has, not just advance linked to this SO — fetch the true total first
	// so "Payment Amount Now" isn't overstated.
	frappe.call({
		method: "desert_stom.api.get_available_advance",
		args: { so_name: frm.doc.name },
		callback(r) {
			const total_advance = (r.message && r.message.total_available_advance) || 0;
			build_completion_dialog(frm, total_advance);
		},
		error() {
			// Don't let a failed lookup silently swallow the click — fall back
			// to the SO's own advance_collected so the dialog still opens.
			build_completion_dialog(frm, frm.doc.advance_collected || 0);
		},
	});
}

function build_completion_dialog(frm, total_advance) {
	// Build item checkboxes
	const item_fields = (frm.doc.items || []).map((item, idx) => ({
		fieldname: `item_${idx}`,
		fieldtype: "Check",
		label: `${item.item_name || item.item_code} (Qty: ${item.qty})`,
		default: 1,
	}));

	const d = new frappe.ui.Dialog({
		title: __("Complete Order"),
		size: "large",
		fields: [
			{
				fieldname: "mode_section",
				fieldtype: "Section Break",
				label: __("Billing Mode"),
			},
			{
				fieldname: "billing_mode",
				fieldtype: "Select",
				label: __("Mode"),
				options: "Full Billing\nInvoice Only\nDelivery Only\nPayment Only",
				default: "Full Billing",
				reqd: 1,
				onchange() {
					const mode = d.get_value("billing_mode");
					d.set_value("create_si", mode === "Full Billing" || mode === "Invoice Only" ? 1 : 0);
					d.set_value("create_pe", mode === "Full Billing" || mode === "Payment Only" ? 1 : 0);
					d.set_value("create_dn", mode === "Full Billing" || mode === "Delivery Only" ? 1 : 0);
				},
			},
			{
				fieldname: "items_section",
				fieldtype: "Section Break",
				label: __("Items"),
			},
			...item_fields,
			{
				fieldname: "discount_section",
				fieldtype: "Section Break",
				label: __("Discount"),
			},
			{
				fieldname: "discount_type",
				fieldtype: "Select",
				label: __("Discount Type"),
				options: "None\nPercentage\nAmount",
				default: "None",
				onchange() {
					const dtype = d.get_value("discount_type");
					d.set_df_property("discount_percentage", "hidden", dtype !== "Percentage");
					d.set_df_property("discount_amount", "hidden", dtype !== "Amount");
					// Recalculate payment amount
					recalc_payment();
				},
			},
			{
				fieldname: "discount_percentage",
				fieldtype: "Float",
				label: __("Discount (%)"),
				default: 0,
				hidden: 1,
				onchange() { recalc_payment(); },
			},
			{
				fieldname: "cb_disc",
				fieldtype: "Column Break",
			},
			{
				fieldname: "discount_amount",
				fieldtype: "Currency",
				label: __("Discount Amount"),
				default: 0,
				hidden: 1,
				onchange() { recalc_payment(); },
			},
			{
				fieldname: "payment_section",
				fieldtype: "Section Break",
				label: __("Payment"),
			},
			{
				fieldname: "total_amount",
				fieldtype: "Currency",
				label: __("Total Amount"),
				default: frm.doc.grand_total,
				read_only: 1,
			},
			{
				fieldname: "advance_paid",
				fieldtype: "Currency",
				label: __("Advance Paid"),
				default: total_advance,
				read_only: 1,
			},
			{
				fieldname: "cb_pay",
				fieldtype: "Column Break",
			},
			{
				fieldname: "payment_amount",
				fieldtype: "Currency",
				label: __("Payment Amount Now"),
				default: Math.max(0, (frm.doc.grand_total || 0) - total_advance),
			},
			{
				fieldname: "mode_of_payment",
				fieldtype: "Link",
				label: __("Mode of Payment"),
				options: "Mode of Payment",
				default: "Cash",
			},
			{
				fieldname: "options_section",
				fieldtype: "Section Break",
				label: __("Document Options"),
			},
			{
				fieldname: "create_si",
				fieldtype: "Check",
				label: __("Create Sales Invoice"),
				default: 1,
			},
			{
				fieldname: "create_pe",
				fieldtype: "Check",
				label: __("Create Payment Entry"),
				default: 1,
			},
			{
				fieldname: "create_dn",
				fieldtype: "Check",
				label: __("Create Delivery Note"),
				default: 1,
			},
			{
				fieldname: "cb_opt",
				fieldtype: "Column Break",
			},
			{
				fieldname: "print_after",
				fieldtype: "Select",
				label: __("Print After Create"),
				options: "None\nInvoice\nDelivery Note\nBoth",
				default: "Invoice",
			},
		],
		primary_action_label: __("Complete"),
		primary_action(values) {
			// Collect selected item indices
			const selected_items = [];
			(frm.doc.items || []).forEach((item, idx) => {
				if (values[`item_${idx}`]) {
					selected_items.push(item.name);
				}
			});

			frappe.call({
				method: "desert_stom.api.complete_order",
				args: {
					so_name: frm.doc.name,
					values: {
						selected_items: selected_items,
						payment_amount: values.payment_amount || 0,
						mode_of_payment: values.mode_of_payment,
						create_si: values.create_si,
						create_pe: values.create_pe,
						create_dn: values.create_dn,
						print_after: values.print_after,
						discount_type: values.discount_type || "None",
						discount_percentage: values.discount_percentage || 0,
						discount_amount: values.discount_amount || 0,
					},
				},
				freeze: true,
				freeze_message: __("Creating documents..."),
				callback(r) {
					if (r.message) {
						let msg_parts = [];
						if (r.message.si) msg_parts.push(__("Sales Invoice: {0}", [r.message.si]));
						if (r.message.pe) msg_parts.push(__("Payment Entry: {0}", [r.message.pe]));
						if (r.message.dn) msg_parts.push(__("Delivery Note: {0}", [r.message.dn]));

						frappe.msgprint({
							title: __("Order Completed"),
							indicator: "green",
							message: msg_parts.join("<br>"),
						});
						d.hide();
						frm.reload_doc();

						// Handle print after create
						if (values.print_after && values.print_after !== "None") {
							if (
								(values.print_after === "Invoice" || values.print_after === "Both") &&
								r.message.si
							) {
								const print_url = frappe.urllib.get_full_url(
									"/printview?doctype=Sales%20Invoice&name=" + encodeURIComponent(r.message.si) + "&format=Tailoring%20Invoice"
								);
								window.open(print_url, "_blank");
							}
							if (
								(values.print_after === "Delivery Note" || values.print_after === "Both") &&
								r.message.dn
							) {
								const print_url = frappe.urllib.get_full_url(
									"/printview?doctype=Delivery%20Note&name=" + encodeURIComponent(r.message.dn) + "&format=Delivery%20Slip"
								);
								window.open(print_url, "_blank");
							}
						}
					}
				},
			});
		},
	});

	// Helper to recalculate payment amount when discount changes
	function recalc_payment() {
		const grand = frm.doc.grand_total || 0;
		const advance = total_advance;
		const dtype = d.get_value("discount_type");
		let disc = 0;
		if (dtype === "Percentage") {
			disc = grand * (d.get_value("discount_percentage") || 0) / 100;
		} else if (dtype === "Amount") {
			disc = d.get_value("discount_amount") || 0;
		}
		const payable = Math.max(0, grand - disc - advance);
		d.set_value("total_amount", grand - disc);
		d.set_value("payment_amount", payable);
	}

	d.show();
}


function update_stitching_status(frm, new_status, send_whatsapp) {
	var completed_reason = null;
	if (new_status === "Process Completed" && frm.doc.return_reason) {
		completed_reason = frm.doc.return_reason;
		frm.set_value("return_reason", "");
	}
	frm.set_value("stitching_status", new_status);
	frm.save("Update").then(() => {
		if (completed_reason) {
			frappe.call({
				method: "frappe.client.insert",
				args: {
					doc: {
						doctype: "Comment",
						comment_type: "Comment",
						reference_doctype: frm.doctype,
						reference_name: frm.docname,
						content: __("Rework completed: {0}", [completed_reason]),
					}
				}
			});
		}
		if (completed_reason) {
			frappe.show_alert({
				message: __("Rework completed: {0}", [completed_reason]),
				indicator: "green",
			}, 7);
		} else {
			frappe.show_alert({
				message: __("Status updated to {0}", [new_status]),
				indicator: "green",
			});
		}
		if (send_whatsapp) {
			send_status_whatsapp(frm, new_status);
		}
	});
}


function show_return_to_job_order_dialog(frm) {
	var d = new frappe.ui.Dialog({
		title: __("Return to Job Order"),
		fields: [
			{
				fieldname: "info",
				fieldtype: "HTML",
				options: '<div style="padding:10px 0 6px;color:#92400E;background:#FEF3C7;border-radius:8px;padding:10px 14px;margin-bottom:8px;font-size:13px;">'
					+ '⚠️ This will move the order back to <strong>Job Order</strong> stage for rework.'
					+ '</div>'
			},
			{
				fieldname: "reason",
				fieldtype: "Small Text",
				label: __("Reason for Return"),
				reqd: 1,
				placeholder: "e.g. Customer trial — needs alteration on shoulder"
			}
		],
		primary_action_label: __("Return to Job Order"),
		primary_action: function(values) {
			frm.set_value("stitching_status", "Job Order");
			frm.set_value("return_reason", values.reason);
			frm.save("Update").then(() => {
				frappe.call({
					method: "frappe.client.insert",
					args: {
						doc: {
							doctype: "Comment",
							comment_type: "Comment",
							reference_doctype: frm.doctype,
							reference_name: frm.docname,
							content: __("Returned to Job Order for rework: {0}", [values.reason]),
						}
					}
				});
				frappe.show_alert({
					message: __("Order returned to Job Order stage"),
					indicator: "orange",
				});
				d.hide();
			});
		}
	});
	d.show();
}


function send_status_whatsapp(frm, status) {
	var phone = frm.doc.customer_phone;
	if (!phone) {
		frappe.msgprint(__("No phone number found for this customer. WhatsApp message not sent."));
		return;
	}

	// Clean phone number (remove spaces, dashes)
	phone = phone.replace(/[\s\-()]/g, "");
	// Add country code if not present
	if (!phone.startsWith("+") && !phone.startsWith("00")) {
		phone = "966" + phone.replace(/^0/, "");
	}
	phone = phone.replace(/^00/, "").replace(/^\+/, "");

	var customer = frm.doc.customer_name || frm.doc.customer;
	var so = frm.doc.name;
	var msg = "";

	if (status === "Job Order") {
		msg = "Dear " + customer + ",\n\n"
			+ "Thank you for your order (" + so + "). "
			+ "We have received your advance payment and your order is now confirmed.\n"
			+ "We will notify you once your garment is ready.\n\n"
			+ "Desert Stom Tailoring";
	} else if (status === "Ready for Delivery") {
		msg = "Dear " + customer + ",\n\n"
			+ "Your order (" + so + ") is ready for delivery! "
			+ "Please visit our shop to collect your garment.\n\n"
			+ "Desert Stom Tailoring";
	}

	if (msg) {
		var url = "https://wa.me/" + phone + "?text=" + encodeURIComponent(msg);
		window.open(url, "_blank");
	}
}


function show_return_dialog(frm) {
	// Build item checkboxes with qty for return
	const item_fields = [];
	(frm.doc.items || []).forEach((item, idx) => {
		item_fields.push({
			fieldname: `return_item_${idx}`,
			fieldtype: "Check",
			label: `${item.item_name || item.item_code} (Qty: ${item.qty}, Rate: ${item.rate})`,
			default: 1,
		});
		item_fields.push({
			fieldname: `return_qty_${idx}`,
			fieldtype: "Float",
			label: __("Return Qty"),
			default: item.qty,
			depends_on: `eval:doc.return_item_${idx}`,
		});
		if (idx < (frm.doc.items || []).length - 1) {
			item_fields.push({ fieldtype: "Section Break" });
		}
	});

	const d = new frappe.ui.Dialog({
		title: __("Sales Return"),
		fields: [
			{
				fieldname: "return_reason",
				fieldtype: "Small Text",
				label: __("Return Reason"),
			},
			{
				fieldname: "items_section",
				fieldtype: "Section Break",
				label: __("Select Items to Return"),
			},
			...item_fields,
			{
				fieldname: "refund_section",
				fieldtype: "Section Break",
				label: __("Refund"),
			},
			{
				fieldname: "create_credit_note",
				fieldtype: "Check",
				label: __("Create Credit Note"),
				default: 1,
			},
			{
				fieldname: "create_refund",
				fieldtype: "Check",
				label: __("Create Refund Payment"),
				default: 0,
			},
			{
				fieldname: "mode_of_payment",
				fieldtype: "Link",
				label: __("Mode of Payment"),
				options: "Mode of Payment",
				default: "Cash",
				depends_on: "eval:doc.create_refund",
			},
		],
		primary_action_label: __("Process Return"),
		primary_action(values) {
			// Collect selected return items
			const return_items = [];
			(frm.doc.items || []).forEach((item, idx) => {
				if (values[`return_item_${idx}`]) {
					return_items.push({
						item_code: item.item_code,
						item_name: item.item_name,
						qty: values[`return_qty_${idx}`] || item.qty,
						rate: item.rate,
						so_detail: item.name,
					});
				}
			});

			if (!return_items.length) {
				frappe.msgprint(__("Please select at least one item to return"));
				return;
			}

			frappe.call({
				method: "desert_stom.api.process_sales_return",
				args: {
					so_name: frm.doc.name,
					return_items: return_items,
					return_reason: values.return_reason || "",
					create_credit_note: values.create_credit_note,
					create_refund: values.create_refund,
					mode_of_payment: values.mode_of_payment || "Cash",
				},
				freeze: true,
				freeze_message: __("Processing return..."),
				callback(r) {
					if (r.message) {
						let msg_parts = [];
						if (r.message.credit_note) {
							msg_parts.push(__("Credit Note: {0}", [r.message.credit_note]));
						}
						if (r.message.return_dn) {
							msg_parts.push(__("Return Delivery Note: {0}", [r.message.return_dn]));
						}
						if (r.message.refund) {
							msg_parts.push(__("Refund Payment: {0}", [r.message.refund]));
						}
						frappe.msgprint({
							title: __("Return Processed"),
							indicator: "green",
							message: msg_parts.join("<br>"),
						});
						d.hide();
						frm.reload_doc();
					}
				},
			});
		},
	});

	d.show();
}


// ---------------------------------------------------------------------------
// Phone-first customer entry (ENFA-782)
// Counter staff identify customers by phone. Typing in Customer Phone lists the
// matching customers (same as the Customer box) and offers "Create a new
// Customer" with the typed number already in the customer's Phone.
// ---------------------------------------------------------------------------

// Digits used for matching: no spaces/dashes, no country code, no leading 0,
// so 0533804408, 533804408 and +966 53 380 4408 all find the same customer.
function ds_phone_search_key(txt) {
	return String(txt || "")
		.replace(/\D/g, "")
		.replace(/^(00966|966)/, "")
		.replace(/^0+/, "");
}

// True when the typed text is a phone number and not a customer name.
function ds_looks_like_phone(txt) {
	txt = String(txt || "").trim();
	return /^\+?[\d\s\-()]+$/.test(txt) && txt.replace(/\D/g, "").length >= 7;
}

function ds_open_new_customer(frm, phone) {
	phone = String(phone || "").trim();
	// Prefill the customer's Phone (custom_phone) in the quick entry; the name stays empty
	frappe.route_options = { custom_phone: phone };
	frappe._from_link = null;
	frappe.ui.form.make_quick_entry("Customer", (doc) => {
		return frappe.run_serially([
			() => frm.set_value("customer_phone", doc.custom_phone || phone),
			() => frm.set_value("customer", doc.name),
		]);
	});
}

function setup_phone_customer_search(frm) {
	// 1. Customer box: a typed phone number + "Create a new Customer" goes to Phone, not Customer Name
	var customer_ctl = frm.fields_dict.customer;
	if (customer_ctl && customer_ctl.new_doc && !customer_ctl._ds_phone_new_doc) {
		customer_ctl._ds_phone_new_doc = true;
		var standard_new_doc = customer_ctl.new_doc;
		customer_ctl.new_doc = function () {
			var typed = this.get_label_value ? this.get_label_value() : this.get_input_value();
			if (ds_looks_like_phone(typed)) {
				ds_open_new_customer(frm, typed);
				return false;
			}
			return standard_new_doc.apply(this, arguments);
		};
	}

	// 2. Customer Phone box: dropdown of matching customers + "Create a new Customer"
	var ctl = frm.fields_dict.customer_phone;
	var AwesompleteClass = window.Awesomplete
		|| (customer_ctl && customer_ctl.awesomplete && customer_ctl.awesomplete.constructor);
	if (!ctl || !ctl.$input || ctl._ds_phone_search || !AwesompleteClass) return;
	ctl._ds_phone_search = true;

	var NEW_CUSTOMER = "__ds_new_customer__";
	var rows = {};
	var request_no = 0;

	var awesomplete = new AwesompleteClass(ctl.$input.get(0), {
		minChars: 0,
		maxItems: 20,
		autoFirst: true,
		list: [],
		filter: function () {
			return true;
		},
		sort: function () {
			return 0;
		},
		data: function (item) {
			return { label: item.label, value: item.value };
		},
		item: function (item) {
			var html;
			if (item.value === NEW_CUSTOMER) {
				html = "<span class='link-option'><i class='fa fa-plus' style='margin-right: 5px;'></i> "
					+ __("Create a new {0}", [__("Customer")]) + "</span>";
			} else {
				var row = rows[item.value] || {};
				html = "<strong>" + frappe.utils.escape_html(row.custom_phone || row.mobile_no || "") + "</strong>"
					+ '<br><span class="small">' + frappe.utils.escape_html(row.customer_name || row.name || "") + "</span>";
			}
			// same markup as the standard Link dropdown; it needs its own click handler
			return $('<div role="option">')
				.on("click", (event) => {
					awesomplete.select(event.currentTarget, event.currentTarget);
				})
				.prop("aria-selected", "false")
				.html("<p>" + html + "</p>")
				.get(0);
		},
		replace: function () {
			// the input is set through frm.set_value in awesomplete-select below
		},
	});

	ctl.$input.on(
		"input",
		frappe.utils.debounce(function (e) {
			var typed = e.target.value;
			var key = ds_phone_search_key(typed);
			if (frm.doc.docstatus !== 0 || key.length < 3) {
				awesomplete.list = [];
				awesomplete.close();
				return;
			}
			var this_request = ++request_no;
			frappe.call({
				method: "frappe.client.get_list",
				type: "GET",
				no_spinner: true,
				args: {
					doctype: "Customer",
					fields: ["name", "customer_name", "custom_phone", "mobile_no"],
					filters: { disabled: 0 },
					or_filters: [
						["custom_phone", "like", "%" + key + "%"],
						["mobile_no", "like", "%" + key + "%"],
					],
					order_by: "modified desc",
					limit_page_length: 10,
				},
				callback: function (r) {
					// ignore answers for text the user has already changed
					if (this_request !== request_no || !ctl.$input.is(":focus")) return;
					rows = {};
					var list = (r.message || []).map(function (row) {
						rows[row.name] = row;
						return { label: row.customer_name || row.name, value: row.name };
					});
					if (ds_looks_like_phone(typed) && frappe.model.can_create("Customer")) {
						list.push({ label: __("Create a new {0}", [__("Customer")]), value: NEW_CUSTOMER });
					}
					awesomplete.list = list;
					awesomplete.evaluate();
				},
			});
		}, 300)
	);

	ctl.$input.on("awesomplete-select", function (e) {
		var o = e.originalEvent;
		var value = o.text && o.text.value;
		var typed = ctl.$input.val();
		o.preventDefault();
		awesomplete.close();
		if (frm.doc.docstatus !== 0) return;

		if (value === NEW_CUSTOMER) {
			ds_open_new_customer(frm, typed);
			return;
		}
		var row = rows[value];
		if (!row) return;
		frappe.run_serially([
			() => frm.set_value("customer_phone", row.custom_phone || row.mobile_no || typed),
			() => frm.set_value("customer", row.name),
		]);
	});
}
