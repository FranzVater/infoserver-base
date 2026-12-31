#!/usr/bin/env python3
"""
Bettet verlinkte /node/imgserve-Bilder in eine ODF-Datei ein — direkt auf Disk.
Liest <file>, schreibt in <file>.tmp, benennt atomar zu <file> um.
Keine Ausgabe bei Erfolg; Fehlermeldungen auf stderr.

Aufruf: python3 embedOdfImages.py <odf_file> <workbase>
Exit 0 bei Erfolg oder wenn keine Links gefunden, Exit 1 bei Fehler.
"""
import sys, os, zipfile, re, html
from io import BytesIO
from urllib.parse import parse_qs

def embed(filepath, workbase):
    try:
        with open(filepath, 'rb') as f:
            data = f.read()
    except Exception as e:
        sys.stderr.write(f'read error: {e}\n')
        sys.exit(1)

    try:
        z = zipfile.ZipFile(BytesIO(data), 'r')
    except Exception:
        return  # Kein ZIP → nichts zu tun

    names = set(z.namelist())
    if 'content.xml' not in names:
        z.close()
        return

    content = z.read('content.xml').decode('utf-8')

    URL_RE = re.compile(r'(xlink:href=")[^"]*/node/imgserve\?([^"]+)(")')
    matches = URL_RE.findall(content)
    if not matches:
        z.close()
        return  # Keine verlinkten imgserve-Bilder → nichts zu tun

    workbase_norm = os.path.normpath(workbase) + os.sep
    replacements = {}   # qs_str → "Pictures/name.ext"
    new_files    = {}   # "Pictures/name.ext" → bytes

    for _, qs_str, _ in matches:
        if qs_str in replacements:
            continue
        try:
            qs      = parse_qs(html.unescape(qs_str))
            lang    = qs.get('lang',    ['de'])[0]
            docdir  = qs.get('docdir',  [''])[0]
            relpath = qs.get('relpath', [''])[0]
        except Exception:
            continue
        if not docdir or not relpath:
            continue

        segs     = [s for s in relpath.replace('\\', '/').split('/')
                    if s and s != '..' and s != '.']
        img_path = os.path.normpath(os.path.join(workbase, lang, docdir, *segs))
        if not img_path.startswith(workbase_norm) or not os.path.isfile(img_path):
            continue

        base = os.path.basename(img_path)
        dest = 'Pictures/' + base
        n = 1
        while dest in names or dest in new_files:
            root, ext2 = os.path.splitext(base)
            dest = f'Pictures/{root}_{n}{ext2}'
            n += 1

        try:
            with open(img_path, 'rb') as f:
                new_files[dest] = f.read()
            replacements[qs_str] = dest
        except Exception:
            continue

    if not replacements:
        z.close()
        return

    def replace_href(m):
        new_name = replacements.get(m.group(2))
        return (m.group(1) + new_name + m.group(3)) if new_name else m.group(0)

    new_content = URL_RE.sub(replace_href, content)

    mime_map = {
        '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
        '.gif': 'image/gif',  '.webp': 'image/webp', '.svg': 'image/svg+xml',
    }
    manifest = z.read('META-INF/manifest.xml').decode('utf-8')
    entries  = ''.join(
        f' <manifest:file-entry manifest:full-path="{n}"'
        f' manifest:media-type="{mime_map.get(os.path.splitext(n)[1].lower(), "application/octet-stream")}"/>\n'
        for n in new_files
    )
    if entries:
        manifest = manifest.replace('</manifest:manifest>', entries + '</manifest:manifest>')

    out = BytesIO()
    with zipfile.ZipFile(out, 'w') as zw:
        # ODF: 'mimetype' muss das erste Element sein und darf nicht komprimiert werden
        if 'mimetype' in names:
            mi = zipfile.ZipInfo('mimetype')
            mi.compress_type = zipfile.ZIP_STORED
            zw.writestr(mi, z.read('mimetype'))
        for item in z.infolist():
            if item.filename == 'mimetype':
                continue  # already written first
            data = (new_content.encode('utf-8') if item.filename == 'content.xml'
                    else manifest.encode('utf-8') if item.filename == 'META-INF/manifest.xml'
                    else z.read(item.filename))
            zw.writestr(item, data, compress_type=item.compress_type)
        for img_name, img_data in new_files.items():
            zw.writestr(img_name, img_data, compress_type=zipfile.ZIP_DEFLATED)

    z.close()

    tmp = filepath + '.embed_tmp'
    try:
        with open(tmp, 'wb') as f:
            f.write(out.getvalue())
        os.replace(tmp, filepath)
        sys.stderr.write(f'embedded {len(new_files)} image(s) into {os.path.basename(filepath)}\n')
    except Exception as e:
        sys.stderr.write(f'write error: {e}\n')
        try: os.unlink(tmp)
        except: pass
        sys.exit(1)

if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.stderr.write('usage: embedOdfImages.py <file> <workbase>\n')
        sys.exit(1)
    embed(sys.argv[1], sys.argv[2])
