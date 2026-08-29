"""Copy original generated image outputs into bounded WebP assets, preserving originals."""
import hashlib
import json
import pathlib
import re
import sys
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
REVIEW = ROOT / 'review/gate-7-world-character-rebuild-mega'
TARGET = ROOT / 'apps/client/public/assets/gate-7'
TARGET.mkdir(parents=True, exist_ok=True)
registry_path = REVIEW / 'art-generation.json'
registry = {row['id']: row for row in json.loads(registry_path.read_text(encoding='utf-8'))} if registry_path.exists() else {}
for input_path in sys.argv[1:]:
    for row in json.loads(pathlib.Path(input_path).read_text(encoding='utf-8')):
        assert re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', row['id'])
        source = row.get('sourcePath')
        if not source:
            match = re.search(r' as (C:\\[^\r\n]+?\.png) by default', row['output_hint'])
            if not match:
                raise ValueError('Image tool returned no local original path: ' + row['id'])
            source = match.group(1)
        source_path = pathlib.Path(source).resolve()
        assert '.codex' in source_path.parts and 'generated_images' in source_path.parts
        target = (TARGET / (row['id'] + '.webp')).resolve()
        assert target.is_relative_to(TARGET.resolve())
        with Image.open(source_path) as im:
            im = im.convert('RGB')
            im.thumbnail((960, 1440), Image.Resampling.LANCZOS)
            im.save(target, 'WEBP', quality=87, method=6)
            width, height = im.size
        data = target.read_bytes()
        registry[row['id']] = {'id':row['id'],'sourcePath':str(source_path),'prompt':row['prompt'],'width':width,'height':height,'assetPath':'/assets/gate-7/'+target.name,'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data)}
registry_path.write_text(json.dumps(list(registry.values()), ensure_ascii=False, indent=2)+'\n',encoding='utf-8')
print(json.dumps({'generatedAssets':len(registry),'bytes':sum(row['bytes'] for row in registry.values()),'originalsPreserved':True}))
