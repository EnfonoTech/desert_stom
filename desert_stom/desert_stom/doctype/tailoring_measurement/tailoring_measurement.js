/* ═══════════════════════════════════════════════════════════
   Desert Stom — Tailoring Measurement Form
   Per-item measurements with cloth_name switcher
   ═══════════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════
   GARMENT TYPE — conditional field config
   Add new garment types here as needed
   ═══════════════════════════════════════════════════════════ */

var GARMENT_CONFIG = {
	'Thobe': {
		required: ['length', 'shoulder', 'sleeve_length', 'loose_1', 'loose_2', 'bottom'],
		hide_sections: []
	},
	'Medical Uniform': {
		required: ['length', 'shoulder'],
		hide_sections: ['collar_neck_section', 'hip_button_section']
	},
	'Bottom': {
		// No top/body measurements needed — only the Bottom Measurements
		// section (Waist, Hip, Length, Loose, Bottom Style) applies.
		// Note: custom_* sections only exist on sites with the production
		// custom fields (Pattern & Stitching, Sleeves, Front Patty) —
		// hiding a field that doesn't exist on a given site is a no-op.
		required: [],
		hide_sections: [
			'collar_neck_section', 'hip_button_section', 'measurements_section',
			'custom_pattern__stitching_details', 'custom_sleeves_measurement',
			'custom_front_patty_measurements_'
		]
	}
};

// Default when garment_type is empty or not in config
var GARMENT_DEFAULT = {
	required: ['length', 'shoulder', 'sleeve_length', 'loose_1', 'loose_2', 'bottom'],
	hide_sections: []
};

var ALL_CONDITIONAL_SECTIONS = [
	'collar_neck_section', 'hip_button_section', 'bottom_measurements_section', 'measurements_section',
	'custom_pattern__stitching_details', 'custom_sleeves_measurement', 'custom_front_patty_measurements_'
];

var ALL_CONDITIONAL_REQUIRED = [
	'length', 'shoulder', 'sleeve_length', 'loose_1', 'loose_2', 'bottom',
	'bottom_size', 'sleeve_loose', 'shoulder_alt', 'sleeve_alt'
];

function apply_garment_config(frm) {
	var gt = frm.doc.garment_type;
	var config = (gt && GARMENT_CONFIG[gt]) ? GARMENT_CONFIG[gt] : GARMENT_DEFAULT;

	// Reset all conditional fields to not required
	ALL_CONDITIONAL_REQUIRED.forEach(function(f) {
		frm.set_df_property(f, 'reqd', 0);
	});

	// Apply required fields for this type
	(config.required || []).forEach(function(f) {
		frm.set_df_property(f, 'reqd', 1);
	});

	// Show all conditional sections first, then hide the ones for this type
	ALL_CONDITIONAL_SECTIONS.forEach(function(s) {
		frm.set_df_property(s, 'hidden', 0);
	});
	(config.hide_sections || []).forEach(function(s) {
		frm.set_df_property(s, 'hidden', 1);
	});

	frm.refresh_fields();
}


var PER_ITEM_FIELDS = [
	"garment_type",
	"length", "shoulder", "sleeve_length", "loose_1", "loose_2",
	"bottom", "bottom_size", "sleeve_loose", "shoulder_alt", "sleeve_alt",
	"collar_style", "collar_type", "neck_style", "neck_type",
	"hip", "hip_type", "special_button",
	"bt_waist", "bt_length", "bt_hip", "bt_loose", "bt_style",
	"custom_stitching_type_", "custom_kally_piece_", "custom_hip_loose_3",
	"custom_sleeve_loose_2", "custom_sleeve_loose_3", "custom_sleeve_loose_3_copy",
	"custom_collar_length", "custom_neck_width",
	"custom_patty_length", "custom_patty_model", "custom_patty_type",
	"custom_front_pocket_line_length", "custom_front_pocket_width",
	"custom_front_pocket_type", "custom_front_pocket_accessories_if_any",
	"custom_side_pocket_line_length_", "custom_side_pocket_length_",
	"custom_side_pocket_type_", "custom_side_pocket_accessories_if_any",
	"custom_pocket_style", "custom_cuff_type", "custom_cuff_length"
];


frappe.ui.form.on("Tailoring Measurement", {
	refresh(frm) {
		$(frm.wrapper).attr("data-doctype", "Tailoring Measurement");
		$(frm.wrapper).find(".form-layout").attr("data-doctype", "Tailoring Measurement");

		// Force reload latest CSS (bust browser cache)
		var oldCss = document.querySelector('link[href*="measurement.css"]');
		if (oldCss) {
			var freshHref = '/assets/desert_stom/css/measurement.css?v=' + (frappe.boot.build_version || Date.now());
			if (oldCss.href.indexOf(freshHref) === -1) {
				oldCss.href = freshHref;
			}
		}

		// Filter extra items to only show "Extras" item group
		frm.set_query("item_code", "extra_items", function() {
			return { filters: { item_group: "Extras" } };
		});

		// Clean up old elements
		$(".sticky-action-bar, .meas-right-panel, #sticky-action-bar, .visual-option-grid").remove();
		$(".meas-summary-banner, .thobe-diagram-card, #meas-progress-wrap, .meas-item-indicator").remove();

		apply_garment_config(frm);
		inject_badges(frm);
		inject_summary_banner(frm);
		inject_thobe_diagram(frm);
		inject_progress_bar(frm);
		update_progress(frm);
		update_cloth_name_options(frm);
		setup_visual_popups(frm);

		// Frappe gives Float inputs inputmode="numeric" (inherited from Int),
		// which hides the decimal point key on the iPhone keypad
		Object.values(frm.fields_dict).forEach(function(field) {
			if (field.df.fieldtype === "Float" && field.$input) {
				field.$input.attr("inputmode", "decimal");
			}
		});

		// Auto-select first cloth if none selected
		if (!frm.doc.cloth_name && frm.doc.measurement_items && frm.doc.measurement_items.length) {
			var firstName = frm.doc.measurement_items[0].item_name || frm.doc.measurement_items[0].item_code;
			if (firstName) {
				frm.set_value("cloth_name", firstName);
			}
		}

		// Load current item's measurements from JSON
		load_from_json(frm);
		frm._previous_cloth = frm.doc.cloth_name || "";

		// Re-apply now that this item's own garment_type has been loaded
		// (may differ from whatever the document-level field held before).
		apply_garment_config(frm);

		// Show item indicator
		inject_item_indicator(frm);

		// Show a thumbnail preview of every selected Style Option value
		refresh_style_preview(frm);
	},

	before_save(frm) {
		save_current_to_json(frm);
	},

	cloth_name(frm) {
		// Save previous item's measurements
		save_current_to_json(frm);

		// Load new item's measurements — including its own garment_type,
		// now that garment_type is tracked per item too.
		load_from_json(frm);

		// Re-sync required/hidden fields for THIS item's garment type.
		// Must run after load_from_json, not before — otherwise it would
		// apply the previous item's garment_type instead of this one's.
		apply_garment_config(frm);

		// Update tracker
		frm._previous_cloth = frm.doc.cloth_name || "";

		// Refresh visual elements
		update_progress(frm);
		update_diagram_labels(frm);
		inject_item_indicator(frm);

		// This item's own per-item style values just got loaded above —
		// show those, not whatever the previous item had selected.
		refresh_style_preview(frm);
	},

	garment_type(frm) {
		apply_garment_config(frm);
		inject_item_indicator(frm);
		refresh_style_preview(frm);
	},

	sales_order(frm) {
		if (frm.doc.sales_order) {
			frappe.db.get_value("Sales Order", frm.doc.sales_order,
				["customer_phone", "delivery_date"], function(r) {
				if (r) {
					if (r.customer_phone && !frm.doc.phone_no) {
						frm.set_value("phone_no", r.customer_phone);
					}
					if (r.delivery_date) {
						if (!frm.doc.promise_date) frm.set_value("promise_date", r.delivery_date);
						if (!frm.doc.delivery_date) frm.set_value("delivery_date", r.delivery_date);
					}
				}
			});
		}
	},

	length(frm) { update_progress(frm); update_diagram_labels(frm); },
	shoulder(frm) { update_progress(frm); update_diagram_labels(frm); },
	sleeve_length(frm) { update_progress(frm); update_diagram_labels(frm); },
	loose_1(frm) { update_progress(frm); update_diagram_labels(frm); },
	loose_2(frm) { update_progress(frm); update_diagram_labels(frm); },
	collar_style(frm) { update_progress(frm); },
	special_button(frm) { update_progress(frm); },
	bottom(frm) { update_progress(frm); update_diagram_labels(frm); },
	sleeve_loose(frm) { update_progress(frm); },
});


/* ═══════════════════════════════════════════════════════════
   PER-ITEM MEASUREMENT SWITCHER (JSON storage)
   ═══════════════════════════════════════════════════════════ */

function save_current_to_json(frm) {
	var key = frm._previous_cloth || frm.doc.cloth_name;
	if (!key) return;

	var data;
	try {
		data = JSON.parse(frm.doc.measurements_json || "{}");
	} catch(e) {
		data = {};
	}

	var item_data = {};
	for (var i = 0; i < PER_ITEM_FIELDS.length; i++) {
		item_data[PER_ITEM_FIELDS[i]] = frm.doc[PER_ITEM_FIELDS[i]] || "";
	}
	data[key] = item_data;
	frm.doc.measurements_json = JSON.stringify(data);
}

function load_from_json(frm) {
	var key = frm.doc.cloth_name;
	if (!key) return;

	var data;
	try {
		data = JSON.parse(frm.doc.measurements_json || "{}");
	} catch(e) {
		data = {};
	}

	var has_entry = data.hasOwnProperty(key);
	var item_data = data[key] || {};

	for (var i = 0; i < PER_ITEM_FIELDS.length; i++) {
		var field = PER_ITEM_FIELDS[i];
		var val = item_data[field];
		if (val !== undefined && val !== null && val !== "") {
			frm.doc[field] = val;
		} else if (field === "garment_type" && has_entry) {
			// This item already has a saved entry, just from before per-item
			// garment_type tracking existed — keep whatever is currently
			// displayed (e.g. loaded from the document itself) instead of
			// wiping it. A brand-new item (no entry at all) falls through
			// to the reset branch below instead, so it doesn't inherit
			// whatever the previously active item's garment_type was.
		} else if (field === "custom_hip_loose_3" && has_entry && !(field in item_data)) {
			// Saved before Hip Loose 3 was kept per item: the document's own
			// value is the only one there is, so keep it instead of showing 0.
		} else {
			var df = frm.fields_dict[field] && frm.fields_dict[field].df;
			if (df && (df.fieldtype === "Float" || df.fieldtype === "Int" || df.fieldtype === "Currency")) {
				frm.doc[field] = 0;
			} else {
				frm.doc[field] = "";
			}
		}
	}
	frm.refresh_fields();
}


/* ═══════════════════════════════════════════════════════════
   ITEM INDICATOR — shows which item is being edited
   ═══════════════════════════════════════════════════════════ */

function inject_item_indicator(frm) {
	$(".meas-item-indicator").remove();

	if (!frm.doc.cloth_name) return;

	var opts = (frm.fields_dict.cloth_name.df.options || "").split("\n").filter(Boolean);
	var idx = opts.indexOf(frm.doc.cloth_name) + 1;
	var total = opts.length;

	if (total <= 0) return;

	var label = 'Editing: <strong>' + frappe.utils.escape_html(frm.doc.cloth_name) + '</strong>';
	if (total > 1) {
		label += ' <span class="mii-count">(' + idx + ' of ' + total + ')</span>';
	}

	var $indicator = $('<div class="meas-item-indicator">' + label + '</div>');

	// "Copy from" menu: every other item on the order. Skipped when the
	// active item is not in the list (idx 0), since it would then offer itself.
	var others = opts.filter(function(opt) { return opt !== frm.doc.cloth_name; });
	if (idx > 0 && others.length && frm.doc.docstatus === 0) {
		$indicator.append(make_copy_menu(frm, others));
	}

	// Garment types like "Bottom" hide the Measurements section; use the
	// Bottom Measurements section then, so the indicator stays visible.
	var section = frm.fields_dict.measurements_section;
	if (section.df.hidden) section = frm.fields_dict.bottom_measurements_section;
	$(section.wrapper).find(".section-head").after($indicator);
}

function make_copy_menu(frm, item_keys) {
	var $menu = $('<div class="dropdown-menu mii-copy-menu"></div>');
	item_keys.forEach(function(key) {
		$('<button type="button" class="dropdown-item"></button>')
			.text(key)
			.on("click", function() { copy_from_item(frm, key); })
			.appendTo($menu);
	});

	return $('<div class="dropdown mii-copy"></div>')
		.append(
			$('<button type="button" class="btn btn-xs btn-default dropdown-toggle" data-toggle="dropdown" aria-haspopup="true" aria-expanded="false"></button>')
				.append('<i class="fa fa-copy"></i> ')
				.append(document.createTextNode(__("Copy from")))
		)
		.append($menu);
}

// Blank numbers are "" when stored by this form but 0 when stored by the server
function has_measurement(val) {
	return val !== undefined && val !== null && val !== "" && val !== 0;
}

function copy_from_item(frm, source_key) {
	var data;
	try {
		data = JSON.parse(frm.doc.measurements_json || "{}");
	} catch(e) {
		data = {};
	}

	var source = data[source_key] || {};
	var filled = PER_ITEM_FIELDS.filter(function(field) { return has_measurement(source[field]); });

	// An item that was only opened has an entry with, at most, a garment type
	if (!filled.some(function(field) { return field !== "garment_type"; })) {
		frappe.show_alert({
			message: __("No measurements saved for {0} yet.", [frappe.utils.escape_html(source_key)]),
			indicator: "orange"
		}, 3);
		return;
	}

	filled.forEach(function(field) { frm.doc[field] = source[field]; });

	// The copied garment type decides which sections and required fields show
	apply_garment_config(frm);
	frm.dirty();
	update_progress(frm);
	update_diagram_labels(frm);
	inject_item_indicator(frm);
	refresh_style_preview(frm);
	frappe.show_alert({
		message: __("Measurements copied from {0}. Adjust as needed.", [frappe.utils.escape_html(source_key)]),
		indicator: "blue"
	}, 4);
}


/* ═══ MEASUREMENT ITEMS CHILD TABLE EVENTS ═══ */
frappe.ui.form.on("Measurement Item", {
	item_code(frm) { update_cloth_name_options(frm); },
	measurement_items_add(frm) { update_cloth_name_options(frm); },
	measurement_items_remove(frm) { update_cloth_name_options(frm); },
});

function update_cloth_name_options(frm) {
	var options = [""];
	var name_count = {};
	var rows = frm.doc.measurement_items || [];

	// First pass: count occurrences of each item name
	rows.forEach(function(row) {
		var name = row.item_name || row.item_code;
		if (name) {
			name_count[name] = (name_count[name] || 0) + 1;
		}
	});

	// Second pass: build unique labels (append #N for duplicates)
	var name_seen = {};
	rows.forEach(function(row) {
		var name = row.item_name || row.item_code;
		if (!name) return;
		name_seen[name] = (name_seen[name] || 0) + 1;

		var label;
		if (name_count[name] > 1) {
			label = name + " #" + name_seen[name];
		} else {
			label = name;
		}
		if (options.indexOf(label) === -1) {
			options.push(label);
		}
	});

	frm.set_df_property("cloth_name", "options", options.join("\n"));
}


/* ═══ BADGES ═══ */
function inject_badges(frm) {
	$(frm.page.main).find(".meas-badges").remove();
	var badges = [];
	if (frm.doc.delivery_type === "Urgent") badges.push('<span class="badge-urgent">Urgent</span>');
	if (frm.doc.thobe) badges.push('<span class="badge-saudi">' + frm.doc.thobe + '</span>');
	if (badges.length) {
		$(frm.page.main).find(".page-head .title-area")
			.append('<div class="meas-badges" style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap;">' + badges.join("") + '</div>');
	}
}


/* ═══ SUMMARY BANNER — full width, before first section ═══ */
function inject_summary_banner(frm) {
	$(".meas-summary-banner").remove();

	var $formLayout = $(frm.wrapper).find(".form-layout");
	var $firstSection = $formLayout.find(".form-section").first();

	var html = '<div class="meas-summary-banner">'
		+ '<div class="msb-section"><div class="msb-label">Invoice</div><div class="msb-value mono">' + (frm.doc.name || "-") + '</div></div>'
		+ '<div class="msb-divider"></div>'
		+ '<div class="msb-section"><div class="msb-label">Customer</div><div class="msb-value">' + (frm.doc.customer_name || "-") + '</div></div>'
		+ '<div class="msb-divider"></div>'
		+ '<div class="msb-section"><div class="msb-label">Phone</div><div class="msb-value mono">' + (frm.doc.phone_no||"-") + '</div></div>'
		+ '<div class="msb-divider"></div>'
		+ '<div class="msb-section"><div class="msb-label">Length</div><div class="msb-value highlight">' + (frm.doc.length||"-") + '</div></div>'
		+ '<div class="msb-section"><div class="msb-label">Shoulder</div><div class="msb-value">' + (frm.doc.shoulder||"-") + '</div></div>'
		+ '<div class="msb-section"><div class="msb-label">Sleeve</div><div class="msb-value highlight">' + (frm.doc.sleeve_length||"-") + '</div></div>'
		+ '</div>';

	if ($firstSection.length) {
		$firstSection.before(html);
	}
}


/* ═══ THOBE DIAGRAM — injected into the right column of the header section ═══ */
function inject_thobe_diagram(frm) {
	$(".thobe-diagram-card").remove();

	var svg = '<svg viewBox="0 0 240 360" xmlns="http://www.w3.org/2000/svg">'
		+ '<path d="M95 20 C95 10,145 10,145 20 L148 30 L190 50 L210 95 L195 100 L175 65 L175 320 C175 335,120 340,120 340 C120 340,65 335,65 320 L65 65 L45 100 L30 95 L50 50 L92 30Z" fill="#EFF6FF" stroke="#2563EB" stroke-width="1.5" stroke-linejoin="round"/>'
		+ '<ellipse cx="120" cy="22" rx="22" ry="8" fill="none" stroke="#2563EB" stroke-width="1" stroke-dasharray="4,2"/>'
		+ '<line x1="120" y1="30" x2="120" y2="200" stroke="#2563EB" stroke-width="0.5" stroke-dasharray="3,3" opacity="0.3"/>'
		+ '<rect x="90" y="110" width="22" height="18" rx="2" fill="none" stroke="#2563EB" stroke-width="0.8" opacity="0.4"/>'
		+ '<line x1="185" y1="22" x2="185" y2="330" stroke="#DC2626" stroke-width="1"/><line x1="180" y1="22" x2="190" y2="22" stroke="#DC2626" stroke-width="0.8"/><line x1="180" y1="330" x2="190" y2="330" stroke="#DC2626" stroke-width="0.8"/><text x="193" y="180" fill="#DC2626" font-size="8" font-weight="600">L</text>'
		+ '<line x1="65" y1="52" x2="175" y2="52" stroke="#2563EB" stroke-width="1"/><line x1="65" y1="48" x2="65" y2="56" stroke="#2563EB" stroke-width="0.8"/><line x1="175" y1="48" x2="175" y2="56" stroke="#2563EB" stroke-width="0.8"/><text x="108" y="48" fill="#2563EB" font-size="8" font-weight="600">S</text>'
		+ '<line x1="32" y1="95" x2="65" y2="62" stroke="#D97706" stroke-width="1"/><text x="22" y="108" fill="#D97706" font-size="8" font-weight="600">SL</text>'
		+ '<line x1="65" y1="100" x2="175" y2="100" stroke="#7C3AED" stroke-width="0.8" stroke-dasharray="4,2"/><text x="100" y="96" fill="#7C3AED" font-size="7" font-weight="600">L1</text>'
		+ '<line x1="65" y1="220" x2="175" y2="220" stroke="#059669" stroke-width="0.8" stroke-dasharray="4,2"/><text x="100" y="216" fill="#059669" font-size="7" font-weight="600">L2</text>'
		+ '<line x1="65" y1="325" x2="175" y2="325" stroke="#6B7280" stroke-width="0.8" stroke-dasharray="4,2"/><text x="105" y="338" fill="#6B7280" font-size="7" font-weight="600">B</text>'
		+ '</svg>';

	var diagramHtml = '<div class="thobe-diagram-card">'
		+ '<div class="diagram-title">Kathoora Measurements</div>' + svg
		+ '<div class="diagram-labels">'
		+ '<div class="dlbl"><span class="dot" style="background:#DC2626"></span>Length<span class="dval" id="dlbl-length">'+(frm.doc.length||"-")+'</span></div>'
		+ '<div class="dlbl"><span class="dot" style="background:#2563EB"></span>Shoulder<span class="dval" id="dlbl-shoulder">'+(frm.doc.shoulder||"-")+'</span></div>'
		+ '<div class="dlbl"><span class="dot" style="background:#D97706"></span>Sleeve<span class="dval" id="dlbl-sleeve">'+(frm.doc.sleeve_length||"-")+'</span></div>'
		+ '<div class="dlbl"><span class="dot" style="background:#7C3AED"></span>Loose 1<span class="dval" id="dlbl-loose1">'+(frm.doc.loose_1||"-")+'</span></div>'
		+ '<div class="dlbl"><span class="dot" style="background:#059669"></span>Loose 2<span class="dval" id="dlbl-loose2">'+(frm.doc.loose_2||"-")+'</span></div>'
		+ '<div class="dlbl"><span class="dot" style="background:#6B7280"></span>Bottom<span class="dval" id="dlbl-bottom">'+(frm.doc.bottom||"-")+'</span></div>'
		+ '</div></div>';

	// Insert into the 3rd column of the header section, after delivery_date
	var $deliveryDate = $(frm.fields_dict.delivery_date.wrapper);
	if ($deliveryDate.length) {
		$deliveryDate.after(diagramHtml);
	}
}

function update_diagram_labels(frm) {
	var m = { "dlbl-length": frm.doc.length, "dlbl-shoulder": frm.doc.shoulder, "dlbl-sleeve": frm.doc.sleeve_length,
		"dlbl-loose1": frm.doc.loose_1, "dlbl-loose2": frm.doc.loose_2, "dlbl-bottom": frm.doc.bottom };
	for (var id in m) { var el = document.getElementById(id); if (el) el.textContent = m[id] || "-"; }
}


/* ═══ PROGRESS BAR — compact, after the summary banner ═══ */
function inject_progress_bar(frm) {
	if (document.getElementById("meas-progress-wrap")) return;

	var $banner = $(".meas-summary-banner");
	if ($banner.length) {
		$banner.after(
			'<div id="meas-progress-wrap">'
			+ '<div class="progress-header"><span>Form Completion</span><span id="meas-pct">0%</span></div>'
			+ '<div class="progress-track"><div class="progress-fill" id="meas-fill" style="width:0%;"></div></div>'
			+ '</div>'
		);
	}
}

function update_progress(frm) {
	var fields = ["length","shoulder","sleeve_length","loose_1","loose_2","collar_style","special_button"];
	var skip = ["Select Button","Select Style","Select Type","Select Pocket","Select Patty"];
	var filled = 0;
	for (var i = 0; i < fields.length; i++) {
		var v = frm.doc[fields[i]];
		if (v && v !== 0 && skip.indexOf(v) === -1) filled++;
	}
	var pct = Math.round((filled / fields.length) * 100);
	var pe = document.getElementById("meas-pct");
	var fe = document.getElementById("meas-fill");
	if (pe) pe.textContent = pct + "%";
	if (fe) fe.style.width = pct + "%";
}


/* ═══════════════════════════════════════════════════════════
   VISUAL POPUP SELECTORS
   Show image cards in a popup when dropdown is clicked
   ═══════════════════════════════════════════════════════════ */

var STYLE_PREVIEW_FIELDS = [
	["collar_style", "Collar Style"],
	["neck_style", "Neck Style"],
	["collar_type", "Collar Type"],
	["neck_type", "Neck Type"],
	["hip", "Hip"],
	["hip_type", "Hip Type"],
	["special_button", "Buttons"],
	["thobe", "Thobe Model"],
	["garment_model", "Garment Model"],
	["bt_style", "Bottom Style"],
	["sleeve_alt", "Sleeve Type"],
	["custom_cuff_type", "Cuff Type"],
	["custom_pocket_style", "Pocket Style"],
	["custom_stitching_type_", "Stitching Type"],
	["custom_patty_model", "Patty Model"],
	["custom_patty_type", "Patty Type"],
	["custom_front_pocket_type", "Front Pocket Type"],
	["custom_front_pocket_accessories_if_any", "Front Pocket Accessories"],
	["custom_side_pocket_type_", "Side Pocket Type"],
	["custom_side_pocket_accessories_if_any", "Side Pocket Accessories"],
];

// Keep "Selected Styles" in sync no matter how a style field was changed —
// via the visual image popup, or by typing/picking directly in the link
// field itself (which didn't refresh the preview before this).
STYLE_PREVIEW_FIELDS.forEach(function (f) {
	frappe.ui.form.on("Tailoring Measurement", f[0], function (frm) {
		refresh_style_preview(frm);
	});
});

function refresh_style_preview(frm) {
	if (!frm.fields_dict.style_preview_html) return;

	var selected = STYLE_PREVIEW_FIELDS
		.filter(function(f) {
			if (!frm.doc[f[0]]) return false;
			// Skip fields that are currently hidden (their section is not
			// relevant for this garment_type, e.g. Thobe Model on a Bottom
			// item) — apply_garment_config() already hides those sections,
			// this just keeps the preview in sync with what's actually shown.
			var field = frm.fields_dict[f[0]];
			if (!field || !field.wrapper) return true;
			return $(field.wrapper).is(":visible");
		})
		.map(function(f) { return { fieldname: f[0], label: f[1], value: frm.doc[f[0]] }; });

	if (!selected.length) {
		frm.fields_dict.style_preview_html.$wrapper.html(
			'<p class="text-muted">No styles selected yet.</p>'
		);
		return;
	}

	frappe.call({
		method: "desert_stom.api.get_style_option_images",
		args: { names: selected.map(function(s) { return s.value; }) },
		callback(r) {
			var images = r.message || {};
			var html = selected.map(function(s) {
				var img = images[s.value];
				var thumb = img
					? '<img src="' + img + '" style="width:70px;height:70px;object-fit:cover;border-radius:6px;border:1px solid #ddd;" onerror="this.outerHTML=\'<div style=&quot;width:70px;height:70px;border-radius:6px;border:1px dashed #ccc;display:flex;align-items:center;justify-content:center;font-size:10px;color:#aaa;&quot;>No image</div>\'">'
					: '<div style="width:70px;height:70px;border-radius:6px;border:1px dashed #ccc;display:flex;align-items:center;justify-content:center;font-size:10px;color:#aaa;">No image</div>';
				return (
					'<div style="display:inline-flex;flex-direction:column;align-items:center;gap:4px;margin:0 12px 12px 0;">' +
					thumb +
					'<span style="font-size:11px;color:#666;text-align:center;max-width:80px;">' + frappe.utils.escape_html(s.label) + '</span>' +
					'<span style="font-size:11px;font-weight:600;color:#333;text-align:center;max-width:80px;">' + frappe.utils.escape_html(s.value) + '</span>' +
					'</div>'
				);
			}).join("");
			frm.fields_dict.style_preview_html.$wrapper.html(
				'<div style="display:flex;flex-wrap:wrap;">' + html + '</div>'
			);
		},
	});
}

function setup_visual_popups(frm) {
	var isReadOnly = frm.doc.docstatus === 1 || frm.doc.docstatus === 2;
	if (isReadOnly) return;

	// DB-driven popups for Link fields
	bind_db_popup_trigger(frm, "collar_style", "Select Collar Style", "Collar Style", "Style Option");
	bind_db_popup_trigger(frm, "neck_style", "Select Neck Style", "Neck Style", "Style Option");
	bind_db_popup_trigger(frm, "collar_type", "Select Collar Type", "Collar Type", "Style Option");
	bind_db_popup_trigger(frm, "neck_type", "Select Neck Type", "Neck Type", "Style Option");
	bind_db_popup_trigger(frm, "hip", "Select Hip Style", "Hip", "Style Option");
	bind_db_popup_trigger(frm, "hip_type", "Select Hip Type", "Hip Type", "Style Option");
	bind_db_popup_trigger(frm, "special_button", "Select Button Type", "Special Button", "Style Option");
	bind_db_popup_trigger(frm, "thobe", "Select Thobe Model", "Thobe Model", "Style Option", make_thobe_svg);
	bind_db_popup_trigger(frm, "garment_model", "Select Garment Model", "Garment Model", "Style Option");
	bind_db_popup_trigger(frm, "bt_style", "Select Bottom Style", "Bottom Style", "Style Option");

	// Production-only custom fields (Pattern & Stitching / Front Patty / Pocket
	// sections) — no-op automatically on sites where these fields don't exist.
	bind_db_popup_trigger(frm, "custom_stitching_type_", "Select Stitching Type", "Stitching Type", "Style Option");
	bind_db_popup_trigger(frm, "custom_patty_model", "Select Patty Model", "Patty Model", "Style Option");
	bind_db_popup_trigger(frm, "custom_patty_type", "Select Patty Type", "Patty Type", "Style Option");
	bind_db_popup_trigger(frm, "custom_front_pocket_type", "Select Front Pocket Type", "Front Pocket Type", "Style Option");
	bind_db_popup_trigger(frm, "custom_front_pocket_accessories_if_any", "Select Front Pocket Accessories", "Front Pocket Accessories", "Style Option");
	bind_db_popup_trigger(frm, "custom_side_pocket_type_", "Select Side Pocket Type", "Side Pocket Type", "Style Option");
	bind_db_popup_trigger(frm, "custom_side_pocket_accessories_if_any", "Select Side Pocket Accessories", "Side Pocket Accessories", "Style Option");
	bind_db_popup_trigger(frm, "sleeve_alt", "Select Sleeve Type", "Sleeve Type", "Style Option");
	bind_db_popup_trigger(frm, "custom_cuff_type", "Select Cuff Type", "Cuff Type", "Style Option");
	bind_db_popup_trigger(frm, "custom_pocket_style", "Select Pocket Style", "Pocket Style", "Style Option");
}

function bind_db_popup_trigger(frm, fieldname, title, category, doctype, fallback_svg_fn) {
	var field = frm.fields_dict[fieldname];
	if (!field) return;

	var $input = $(field.wrapper).find("input");
	if (!$input.length) return;

	$input.addClass("vo-select-trigger");
	$input.off("mousedown.vo").on("mousedown.vo", function(e) {
		e.preventDefault();
		e.stopPropagation();
		show_db_visual_popup(frm, fieldname, title, category, doctype, fallback_svg_fn);
		return false;
	});
}

function show_db_visual_popup(frm, fieldname, title, category, doctype, fallback_svg_fn) {
	$(".vo-catalog-overlay").remove();
	var currentVal = frm.doc[fieldname] || "";

	frappe.call({
		method: "frappe.client.get_list",
		args: {
			doctype: doctype || "Style Option",
			filters: category ? [["category", "=", category]] : [],
			fields: ["name", "image"],
			limit_page_length: 200,
			order_by: "name asc"
		},
		callback: function(r) {
			var allItems = r.message || [];

			function buildCards(items) {
				var none_selected = !currentVal;
				var html = '<div class="vo-catalog-card' + (none_selected ? ' selected' : '') + '" data-value="">'
					+ '<div class="vo-catalog-img"><svg viewBox="0 0 64 64">'
					+ '<rect x="8" y="8" width="48" height="48" rx="8" fill="#F9FAFB" stroke="#D1D5DB" stroke-width="1.5"/>'
					+ '<line x1="18" y1="18" x2="46" y2="46" stroke="#D1D5DB" stroke-width="2"/>'
					+ '<line x1="46" y1="18" x2="18" y2="46" stroke="#D1D5DB" stroke-width="2"/></svg></div>'
					+ '<div class="vo-catalog-label">None</div></div>';

				for (var i = 0; i < items.length; i++) {
					var item = items[i];
					var sel = (item.name === currentVal);
					var imgHtml;
					if (item.image) {
						imgHtml = '<img src="' + item.image + '" />';
					} else if (fallback_svg_fn) {
						imgHtml = fallback_svg_fn(item.name);
					} else {
						imgHtml = '<svg viewBox="0 0 64 64"><path d="M10 48 Q10 14 32 8 Q54 14 54 48" fill="#F0FDF4" stroke="#059669" stroke-width="1.5"/>'
							+ '<path d="M18 40 Q32 26 46 40" fill="#ECFDF5" stroke="#059669" stroke-width="1"/>'
							+ '<circle cx="32" cy="44" r="2" fill="#059669"/></svg>';
					}
					html += '<div class="vo-catalog-card' + (sel ? ' selected' : '') + '" data-value="' + item.name.replace(/"/g, '&quot;') + '">'
						+ '<div class="vo-catalog-img">' + imgHtml + '</div>'
						+ '<div class="vo-catalog-label">' + item.name + '</div></div>';
				}

				if (!allItems.length) {
					html = '<div class="vo-catalog-empty">No options found yet.<br>'
						+ 'Add them via <strong>Style Option</strong> master.</div>';
				}
				return html;
			}

			var $overlay = $('<div class="vo-catalog-overlay">'
				+ '<div class="vo-catalog-panel">'
				+ '<div class="vo-catalog-header">'
				+ '<div class="vo-catalog-title">' + title + '</div>'
				+ '<input type="text" class="vo-catalog-search" placeholder="&#128269; Search..." />'
				+ '<button class="vo-catalog-close">&times;</button>'
				+ '</div>'
				+ '<div class="vo-catalog-body">'
				+ '<div class="vo-catalog-grid">' + buildCards(allItems) + '</div>'
				+ '</div></div></div>');

			$("body").append($overlay);

			function bindClicks() {
				$overlay.find(".vo-catalog-card").off("click").on("click", function() {
					var val = $(this).data("value");
					frm.set_value(fieldname, val || null);
					refresh_style_preview(frm);
					$overlay.remove();
				});
			}
			bindClicks();

			$overlay.find(".vo-catalog-search").on("input", function() {
				var q = $(this).val().toLowerCase().trim();
				var filtered = q ? allItems.filter(function(it) {
					return it.name.toLowerCase().indexOf(q) !== -1;
				}) : allItems;
				$overlay.find(".vo-catalog-grid").html(buildCards(filtered));
				bindClicks();
			}).on("mousedown", function(e) { e.stopPropagation(); });

			$overlay.find(".vo-catalog-close").on("click", function() { $overlay.remove(); });
			$overlay.on("click", function(e) {
				if ($(e.target).hasClass("vo-catalog-overlay")) $overlay.remove();
			});
			$(document).one("keydown.vo", function(e) {
				if (e.key === "Escape") $overlay.remove();
			});
		}
	});
}

function bind_popup_trigger(frm, config) {
	var field = frm.fields_dict[config.fieldname];
	if (!field) return;

	var $select = $(field.wrapper).find("select");
	if (!$select.length) return;

	$select.addClass("vo-select-trigger");

	$select.off("mousedown.vo").on("mousedown.vo", function(e) {
		e.preventDefault();
		e.stopPropagation();
		show_visual_popup(frm, config);
		return false;
	});
}


function show_visual_popup(frm, config) {
	$(".vo-popup-overlay").remove();

	var field = frm.fields_dict[config.fieldname];
	if (!field) return;

	var options = (field.df.options || "").split("\n").filter(function(o) { return o.trim(); });
	var skip = ["Select Button","Select Style","Select Type","Select Pocket","Select Patty"];
	var currentVal = frm.doc[config.fieldname] || "";

	var cardsHtml = '';
	for (var i = 0; i < options.length; i++) {
		var opt = options[i].trim();
		if (!opt || skip.indexOf(opt) !== -1) continue;

		var isSelected = (opt === currentVal);
		var svgIcon = config.icon_fn(opt, i);

		cardsHtml += '<div class="vo-popup-card' + (isSelected ? ' selected' : '') + '" data-value="' + opt.replace(/"/g, '&quot;') + '">'
			+ '<div class="vo-icon">' + svgIcon + '</div>'
			+ '<div class="vo-label">' + opt + '</div>'
			+ '</div>';
	}

	var popupHtml = '<div class="vo-popup-overlay">'
		+ '<div class="vo-popup-panel">'
		+ '<div class="vo-popup-header">'
		+ '<div class="vo-popup-title">' + config.title + '</div>'
		+ '<button class="vo-popup-close">&times;</button>'
		+ '</div>'
		+ '<div class="vo-popup-body">'
		+ '<div class="vo-popup-grid' + (config.compact ? ' compact' : '') + '">'
		+ cardsHtml
		+ '</div></div></div></div>';

	var $popup = $(popupHtml);
	$("body").append($popup);

	$popup.find(".vo-popup-close").on("click", function() { $popup.remove(); });
	$popup.on("click", function(e) {
		if ($(e.target).hasClass("vo-popup-overlay")) $popup.remove();
	});
	$popup.find(".vo-popup-card").on("click", function() {
		var val = $(this).data("value");
		frm.set_value(config.fieldname, val);
		$popup.remove();
	});
	$(document).one("keydown.vo", function(e) {
		if (e.key === "Escape") $popup.remove();
	});
}


/* ═══════════════════════════════════════════════════════════
   SVG ICON GENERATORS
   ═══════════════════════════════════════════════════════════ */

function make_collar_svg(label) {
	var L = label.toUpperCase();
	if (L === "NONE") {
		return '<svg viewBox="0 0 64 64"><rect x="8" y="8" width="48" height="48" rx="8" fill="#F9FAFB" stroke="#D1D5DB" stroke-width="1.5"/>'
			+ '<line x1="18" y1="18" x2="46" y2="46" stroke="#D1D5DB" stroke-width="2"/><line x1="46" y1="18" x2="18" y2="46" stroke="#D1D5DB" stroke-width="2"/></svg>';
	}
	if (L.indexOf("SHAPE") !== -1) {
		return '<svg viewBox="0 0 64 64">'
			+ '<path d="M8 48 L8 20 Q32 2 56 20 L56 48" fill="#DBEAFE" stroke="#2563EB" stroke-width="1.5" stroke-linejoin="round"/>'
			+ '<path d="M14 42 Q32 24 50 42" fill="#EFF6FF" stroke="#2563EB" stroke-width="1.2"/>'
			+ '<path d="M20 38 Q32 28 44 38" fill="none" stroke="#93C5FD" stroke-width="0.8" stroke-dasharray="3,2"/>'
			+ '<line x1="32" y1="32" x2="32" y2="48" stroke="#2563EB" stroke-width="0.8" stroke-dasharray="2,2"/>'
			+ '<circle cx="32" cy="46" r="2" fill="#2563EB"/></svg>';
	}
	if (L.indexOf("SAADA") !== -1 || L.indexOf("SADA") !== -1) {
		return '<svg viewBox="0 0 64 64">'
			+ '<path d="M8 48 L8 18 L20 10 L44 10 L56 18 L56 48" fill="#FEF3C7" stroke="#D97706" stroke-width="1.5" stroke-linejoin="round"/>'
			+ '<path d="M16 40 L32 26 L48 40" fill="#FFFBEB" stroke="#D97706" stroke-width="1.2"/>'
			+ '<line x1="32" y1="10" x2="32" y2="26" stroke="#D97706" stroke-width="0.8"/>'
			+ '<rect x="29" y="12" width="6" height="4" rx="1" fill="none" stroke="#F59E0B" stroke-width="0.6"/>'
			+ '<circle cx="32" cy="44" r="2" fill="#D97706"/></svg>';
	}
	if (L.indexOf("FRANCY") !== -1) {
		return '<svg viewBox="0 0 64 64">'
			+ '<path d="M8 48 Q12 8 32 4 Q52 8 56 48" fill="#EDE9FE" stroke="#7C3AED" stroke-width="1.5" stroke-linejoin="round"/>'
			+ '<path d="M18 38 Q32 20 46 38" fill="#F5F3FF" stroke="#7C3AED" stroke-width="1.2"/>'
			+ '<circle cx="32" cy="14" r="3.5" fill="#7C3AED" opacity="0.2" stroke="#7C3AED" stroke-width="0.8"/>'
			+ '<path d="M24 30 Q28 24 32 26 Q36 24 40 30" fill="none" stroke="#A78BFA" stroke-width="0.8"/>'
			+ '<circle cx="32" cy="44" r="2" fill="#7C3AED"/>'
			+ '<line x1="32" y1="20" x2="32" y2="38" stroke="#7C3AED" stroke-width="0.6" stroke-dasharray="2,2"/></svg>';
	}
	if (L.indexOf("MALAKI") !== -1) {
		return '<svg viewBox="0 0 64 64">'
			+ '<rect x="6" y="8" width="52" height="36" rx="6" fill="#FEE2E2" stroke="#DC2626" stroke-width="1.5"/>'
			+ '<path d="M18 28 L32 16 L46 28" fill="#FFF1F2" stroke="#DC2626" stroke-width="1.2"/>'
			+ '<rect x="22" y="34" width="20" height="12" rx="2" fill="none" stroke="#F87171" stroke-width="0.8"/>'
			+ '<line x1="32" y1="34" x2="32" y2="46" stroke="#F87171" stroke-width="0.6"/>'
			+ '<circle cx="26" cy="12" r="1.5" fill="#DC2626" opacity="0.3"/><circle cx="38" cy="12" r="1.5" fill="#DC2626" opacity="0.3"/></svg>';
	}
	return '<svg viewBox="0 0 64 64">'
		+ '<path d="M10 48 Q10 14 32 8 Q54 14 54 48" fill="#F0FDF4" stroke="#059669" stroke-width="1.5"/>'
		+ '<path d="M18 40 Q32 26 46 40" fill="#ECFDF5" stroke="#059669" stroke-width="1"/>'
		+ '<circle cx="32" cy="44" r="2" fill="#059669"/></svg>';
}

function make_button_svg(label) {
	var L = label.toUpperCase();
	if (L.indexOf("SPECIAL") !== -1) {
		return '<svg viewBox="0 0 64 64">'
			+ '<rect x="4" y="4" width="56" height="56" rx="8" fill="#FFFBEB" stroke="#D97706" stroke-width="0.5"/>'
			+ '<circle cx="32" cy="18" r="7" fill="#FEF3C7" stroke="#D97706" stroke-width="1.5"/>'
			+ '<path d="M28 18 L36 18 M32 14 L32 22" stroke="#D97706" stroke-width="1"/>'
			+ '<circle cx="32" cy="38" r="7" fill="#FEF3C7" stroke="#D97706" stroke-width="1.5"/>'
			+ '<path d="M28 38 L36 38 M32 34 L32 42" stroke="#D97706" stroke-width="1"/></svg>';
	}
	if (L.indexOf("NORMAL") !== -1) {
		return '<svg viewBox="0 0 64 64">'
			+ '<rect x="4" y="4" width="56" height="56" rx="8" fill="#EFF6FF" stroke="#2563EB" stroke-width="0.5"/>'
			+ '<circle cx="32" cy="18" r="7" fill="#DBEAFE" stroke="#2563EB" stroke-width="1.5"/>'
			+ '<circle cx="29" cy="16" r="1.2" fill="#2563EB"/><circle cx="35" cy="16" r="1.2" fill="#2563EB"/>'
			+ '<circle cx="29" cy="20" r="1.2" fill="#2563EB"/><circle cx="35" cy="20" r="1.2" fill="#2563EB"/>'
			+ '<circle cx="32" cy="38" r="7" fill="#DBEAFE" stroke="#2563EB" stroke-width="1.5"/>'
			+ '<circle cx="29" cy="36" r="1.2" fill="#2563EB"/><circle cx="35" cy="36" r="1.2" fill="#2563EB"/>'
			+ '<circle cx="29" cy="40" r="1.2" fill="#2563EB"/><circle cx="35" cy="40" r="1.2" fill="#2563EB"/></svg>';
	}
	if (L.indexOf("GAFIT") !== -1) {
		return '<svg viewBox="0 0 64 64">'
			+ '<rect x="4" y="4" width="56" height="56" rx="8" fill="#F0FDF4" stroke="#059669" stroke-width="0.5"/>'
			+ '<rect x="18" y="12" width="28" height="10" rx="3" fill="#D1FAE5" stroke="#059669" stroke-width="1.5"/>'
			+ '<rect x="26" y="14" width="12" height="6" rx="1.5" fill="#059669" opacity="0.2"/>'
			+ '<rect x="18" y="36" width="28" height="10" rx="3" fill="#D1FAE5" stroke="#059669" stroke-width="1.5"/>'
			+ '<rect x="26" y="38" width="12" height="6" rx="1.5" fill="#059669" opacity="0.2"/></svg>';
	}
	if (L.indexOf("NO") !== -1) {
		return '<svg viewBox="0 0 64 64">'
			+ '<rect x="4" y="4" width="56" height="56" rx="8" fill="#F9FAFB" stroke="#D1D5DB" stroke-width="0.5"/>'
			+ '<circle cx="32" cy="32" r="16" fill="none" stroke="#D1D5DB" stroke-width="1.5"/>'
			+ '<line x1="20" y1="20" x2="44" y2="44" stroke="#D1D5DB" stroke-width="2"/></svg>';
	}
	return '<svg viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="8" fill="#F9FAFB" stroke="#D1D5DB" stroke-width="1"/>'
		+ '<text x="32" y="36" text-anchor="middle" fill="#9CA3AF" font-size="14" font-weight="600">?</text></svg>';
}

function make_thobe_svg(label) {
	var L = label.toLowerCase();
	var fills = { saudi: ["#EFF6FF","#2563EB"], gulf: ["#FEF3C7","#D97706"], kuwait: ["#F0FDF4","#059669"], other: ["#F9FAFB","#6B7280"] };
	var c = fills[L] || fills.other;

	var body = '<path d="M22 10 C22 5,42 5,42 10 L44 16 L56 24 L62 40 L56 42 L48 28 L48 58 C48 60,32 62,32 62 C32 62,16 60,16 58 L16 28 L8 42 L2 40 L8 24 L20 16Z" fill="'+c[0]+'" stroke="'+c[1]+'" stroke-width="1.2" stroke-linejoin="round"/>';
	var collar = '<ellipse cx="32" cy="11" rx="8" ry="3.5" fill="none" stroke="'+c[1]+'" stroke-width="0.8"/>';

	var details = '';
	if (L === "saudi") {
		details = '<line x1="32" y1="16" x2="32" y2="45" stroke="'+c[1]+'" stroke-width="0.5" stroke-dasharray="2,2"/>'
			+ '<rect x="24" y="28" width="7" height="5" rx="1" fill="none" stroke="'+c[1]+'" stroke-width="0.5"/>';
	} else if (L === "gulf") {
		details = '<path d="M28 12 Q32 8 36 12" fill="none" stroke="'+c[1]+'" stroke-width="0.8"/>'
			+ '<rect x="23" y="26" width="8" height="7" rx="1" fill="none" stroke="'+c[1]+'" stroke-width="0.5"/>'
			+ '<line x1="23" y1="29" x2="31" y2="29" stroke="'+c[1]+'" stroke-width="0.4"/>';
	} else if (L === "kuwait") {
		details = '<line x1="26" y1="12" x2="38" y2="12" stroke="'+c[1]+'" stroke-width="1"/>'
			+ '<line x1="32" y1="12" x2="32" y2="40" stroke="'+c[1]+'" stroke-width="0.4" stroke-dasharray="2,2"/>'
			+ '<line x1="16" y1="48" x2="16" y2="56" stroke="'+c[1]+'" stroke-width="0.6"/>'
			+ '<line x1="48" y1="48" x2="48" y2="56" stroke="'+c[1]+'" stroke-width="0.6"/>';
	} else {
		details = '<text x="32" y="40" text-anchor="middle" fill="'+c[1]+'" font-size="8" font-weight="600">?</text>';
	}

	return '<svg viewBox="0 0 64 64">' + body + collar + details + '</svg>';
}


/* ═══ EXTRAS CHILD TABLE — auto-calculate amount ═══ */
frappe.ui.form.on("Measurement Extra Item", {
	qty(frm, cdt, cdn) {
		_calc_extra_amount(cdt, cdn);
		frm.refresh_field("extra_items");
	},
	rate(frm, cdt, cdn) {
		_calc_extra_amount(cdt, cdn);
		frm.refresh_field("extra_items");
	},
	item_code(frm, cdt, cdn) {
		// rate is fetched automatically; recalc after fetch completes
		setTimeout(function() {
			_calc_extra_amount(cdt, cdn);
			frm.refresh_field("extra_items");
		}, 500);
	},
});

function _calc_extra_amount(cdt, cdn) {
	var row = locals[cdt][cdn];
	row.amount = flt(row.qty) * flt(row.rate);
}
