"""Pack a built HTTP preview without stale films or duplicate transfer caches."""
from argparse import ArgumentParser
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / 'dist' / 'cloud'
FILMS = {f'film/{name}-v5.{suffix}' for name in ('portrait','landscape')
         for suffix in ('mp4','jpg')}


def package(destination, offline=False):
    destination = Path(destination).resolve()
    if not (SITE / 'index.html').exists():
        raise SystemExit('Run python packaging/cloud/build.py first.')
    if SITE.resolve() in destination.parents:
        raise SystemExit('Place the archive outside dist/cloud.')
    if offline and not all((SITE / item).exists() for item in FILMS):
        raise SystemExit('Both released v5 film pairs are required for --offline.')
    destination.parent.mkdir(parents=True, exist_ok=True)
    size = 0
    with ZipFile(destination, 'w', ZIP_DEFLATED, compresslevel=7) as out:
        launcher = Path(__file__).with_name('start_preview.py')
        out.write(launcher, launcher.name)
        size += launcher.stat().st_size
        for src in sorted(SITE.rglob('*')):
            if not src.is_file():
                continue
            name = src.relative_to(SITE).as_posix()
            if src.suffix == '.gz' and src.with_suffix('').is_file():
                continue
            if name.startswith('film/') and src.suffix in ('.mp4','.jpg'):
                if not offline or name not in FILMS:
                    continue
            if name == 'film/index.html':
                # Same source-only fallback as coastal_site.py. Avoid bundling
                # copies of the two previous trailers in a simulation archive.
                player = Path(__file__).with_name('film.html').read_text(encoding='utf8')
                if not offline:
                    player = player.replace('const base=name+',
                        "const base='https://fmu.agncode.top/film/'+name+")
                data = player.encode()
                out.writestr(name, data)
                size += len(data)
            else:
                size += src.stat().st_size
                out.write(src, name, compress_type=ZIP_STORED if src.suffix in
                          ('.mp4','.jpg','.webp','.zip','.png') else ZIP_DEFLATED)
    with ZipFile(destination) as check:
        if check.testzip() is not None:
            raise OSError('Failed ZIP CRC check')
        print(f'{len(check.infolist())} files, {size:,} unpacked bytes, '
              f'{destination.stat().st_size:,} ZIP bytes. {destination}')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path, nargs='?', default=ROOT/'dist/MarineRoboStudio-web.zip')
    parser.add_argument('--offline', action='store_true', help='Include current films instead of streaming them.')
    args = parser.parse_args()
    package(args.destination, args.offline)
