# Urdu PDF font (text-encoded)

`NotoNastaliqUrdu-Regular.ttf.zlib.b64` and
`NotoNastaliqUrdu-Bold.ttf.zlib.b64` are the Noto Nastaliq Urdu
Regular/Bold TTFs (Google Fonts, SIL Open Font License 1.1),
zlib-compressed and base64-encoded as plain UTF-8 text.

Why text: the repository ships through a UTF-8 snapshot push that
cannot carry binary files, and the backend must shape Urdu PDF
labels offline with no download. `app/services/pdf_i18n.py` decodes
an asset to a cache file on first use and only uses it when the
decoded sha256 matches the original TTF:

- Regular: `fe24c4a05b19482beac11e4b90a0f6754214f1cb5e925cf9e86b48283ac37522`
- Bold: `6b81290dc928bac40fa4b71370f4ef260ad8c33d17be38eab05376490077ebc4`

Regenerate from a TTF with:

```python
import base64, textwrap, zlib
data = open("NotoNastaliqUrdu-Regular.ttf", "rb").read()
enc = base64.b64encode(zlib.compress(data, 9)).decode()
open("NotoNastaliqUrdu-Regular.ttf.zlib.b64", "w").write(
    "\n".join(textwrap.wrap(enc, 76)) + "\n")
```

Then update the sha256 in `pdf_i18n.py` and above. A real TTF placed
in this folder (or in `SFM_URDU_FONT_DIR`) still takes precedence.
