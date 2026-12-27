import re

import frappe

FIELD = "custom_hip_loose_3"
CARDS = ("Measurement Card", "Measurement Card 1", "Measurement Card2")

# Measurements saved before Hip Loose 3 was kept per cloth hold one value for the
# whole document. With several cloths nobody knows which one it belongs to, so the
# card says "Check" instead of printing a number that may be wrong.
VALUE = (
	"{%- set hip_loose_3 = m.get('custom_hip_loose_3') if m.get('custom_hip_loose_3') is not none"
	" else ('Check' if mdata | length > 1 and doc.custom_hip_loose_3 else doc.custom_hip_loose_3) -%}"
)
PLAIN = "{{ hip_loose_3 }}"
OR_DASH = '{{ hip_loose_3 or "-" }}'
DOC_OR_DASH = '{{ doc.custom_hip_loose_3 or "-" }}'
UNIT = "{% if hip_loose_3 != 'Check' %}cm{% endif %}"

# wkhtmltopdf has no CSS grid and gives every cell its own row, so one more cell can
# push the signature to a new page. There, Loose 2 and Hip Loose 3 share a row.
# Browsers know @supports and keep the normal three-column grid.
PAIR_CSS = """	.mc-pair { float: left; width: 50%; -webkit-box-sizing: border-box; box-sizing: border-box; }
	.mc-pair + .mc-meas-cell:not(.mc-pair) { clear: both; }
	@supports (display: grid) { .mc-pair { float: none; width: auto; } }
</style>"""


def cell(value, unit="cm"):
	return (
		'<div class="mc-meas-cell mc-pair"><div class="mc-meas-label">Hip Loose 3</div>'
		f'<div class="mc-meas-value">{value}</div><div class="mc-meas-unit">{unit}</div></div>'
	)


def add_hip_loose_3(html):
	"""Return the card html with a Hip Loose 3 cell after every Loose 2 cell."""
	if not html or FIELD in html:
		return html

	html = re.sub(
		r'<div class="mc-meas-cell">(\s*<div class="mc-meas-label">Loose 2</div>)',
		r'<div class="mc-meas-cell mc-pair">\1',
		html,
	).replace("</style>", PAIR_CSS, 1)

	# Measurement Card 1 and Card2: one line per cell, empty ones left out
	html = re.sub(
		r"([ \t]*)(\{% if m\.get\('loose_2'\) %\}.*\{% endif %\})\n",
		lambda k: f"{k[0]}{k[1]}{VALUE}\n{k[1]}{{% if hip_loose_3 %}}{cell(PLAIN, UNIT)}{{% endif %}}\n",
		html,
	)
	# Measurement Card: multi-line cell, empty ones shown as "-"
	html = re.sub(
		r'([ \t]*)<div class="mc-meas-cell mc-pair">\s*<div class="mc-meas-label">Loose 2</div>\s*'
		r'<div class="mc-meas-value">\{\{ m\.get\("loose_2", ""\) or "-" \}\}</div>\s*'
		r'<div class="mc-meas-unit">cm</div>\s*</div>\n',
		lambda k: f"{k[0]}{k[1]}{VALUE}\n{k[1]}{cell(OR_DASH, UNIT)}\n",
		html,
	)
	# Measurement Card without per-cloth data: values straight from the document
	return re.sub(
		r'([ \t]*)<div class="mc-meas-cell mc-pair"><div class="mc-meas-label">Loose 2</div>'
		r'<div class="mc-meas-value">\{\{ doc\.loose_2 or "-" \}\}</div>.*\n',
		lambda k: f"{k[0]}{k[1]}{cell(DOC_OR_DASH)}\n",
		html,
	)


def execute():
	for name in CARDS:
		if not frappe.db.exists("Print Format", name):
			continue
		card = frappe.get_doc("Print Format", name)
		html = add_hip_loose_3(card.html)
		if html != card.html:
			card.html = html
			card.save(ignore_permissions=True)
