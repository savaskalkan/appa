"""Generates appa logo options: gpt-image-2 (OpenAI) and Leonardo Phoenix, keys from the environment (OPENAI_API_KEY, LEONARDO_API_KEY).
usage: python3 design/gen-logos.py [name ...]   (no names = all)"""
import base64, json, os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
def key(name):
    """API keys come from the environment (OPENAI_API_KEY, LEONARDO_API_KEY)."""
    if not os.environ.get(name):
        sys.exit(f'Set {name} in the environment.')
    return os.environ[name]
OUT = os.path.join(HERE, 'logo-options')

STYLE = ('Premium iOS app icon, perfectly centered, flat vector, crisp geometric shapes, generous padding, '
         'solid ink-black background #0C0C0F, ivory #F3F0EA and one lime-yellow accent #D4F25C only, '
         'no gradients, no shadows, no 3D, no extra text, no mockup, full-bleed square.')
GPT = {
    'pebble': 'A smooth rounded pebble-shaped pendant silhouette in ivory, with one thin lime ring around it like a single sound ripple.',
    'echo-a': 'A lowercase single-storey letter "a" constructed from three concentric open arcs like sound ripples, the innermost arc lime.',
    'two-voices': 'Two overlapping soft rounded speech shapes forming an abstract lowercase "a"; ivory shape and lime shape, the overlap in ink.',
    'wave-loop': 'One continuous thick rounded line that starts as a short voice waveform and loops into a lowercase letter "a", lime line.',
    'ear-spiral': 'A minimal ear drawn as a single ivory spiral stroke that ends in a small lime dot, evoking memory and listening.',
    'wordmark': 'The lowercase wordmark "appa" in a custom bold geometric sans, ivory, the two p descenders shaped like two audio level bars, one of them lime. Spell exactly: appa.',
}
LEO = {
    'leo-orb': 'Minimal abstract logo mark for a voice memory app named appa: a soft lime orb with three thin ivory sound ripples on one side.',
    'leo-monogram': 'Minimal monogram logo: lowercase letter a made of a single rounded ivory stroke with a lime dot as its heart, voice and memory.',
}

def gpt(name, prompt):
    out = os.path.join(OUT, f'{name}.png')
    body = json.dumps({'model': 'gpt-image-2', 'prompt': f'{prompt} {STYLE}', 'size': '1024x1024', 'n': 1})
    r = subprocess.run(['curl', '-s', 'https://api.openai.com/v1/images/generations', '-H', f'Authorization: Bearer {key("OPENAI_API_KEY")}',
                        '-H', 'Content-Type: application/json', '-d', body], capture_output=True, text=True).stdout
    data = json.loads(r)
    if 'data' not in data:
        return f'{name}: {r[:300]}'
    open(out, 'wb').write(base64.b64decode(data['data'][0]['b64_json']))
    return out

def leo(name, prompt):
    out = os.path.join(OUT, f'{name}.png')
    api = 'https://cloud.leonardo.ai/api/rest/v1'
    hdr = ['-H', f'authorization: Bearer {key("LEONARDO_API_KEY")}', '-H', 'accept: application/json', '-H', 'content-type: application/json']
    body = json.dumps({'prompt': f'{prompt} {STYLE}', 'modelId': 'de7d3faf-762f-48e0-b3b7-9d0ac3a3fcf3', 'width': 1024, 'height': 1024, 'num_images': 1, 'contrast': 3.5})
    job = json.loads(subprocess.run(['curl', '-s', '-X', 'POST', f'{api}/generations', *hdr, '-d', body], capture_output=True, text=True).stdout or '{}')
    gid = (job.get('sdGenerationJob') or {}).get('generationId')
    if not gid:
        return f'{name}: {json.dumps(job)[:300]}'
    for _ in range(60):
        time.sleep(5)
        g = json.loads(subprocess.run(['curl', '-s', f'{api}/generations/{gid}', *hdr], capture_output=True, text=True).stdout).get('generations_by_pk') or {}
        if g.get('status') == 'COMPLETE':
            subprocess.run(['curl', '-s', '-L', g['generated_images'][0]['url'], '-o', out], check=True)
            return out
        if g.get('status') == 'FAILED':
            return f'{name}: failed'
    return f'{name}: timeout'

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    jobs = [(gpt, n, p) for n, p in GPT.items()] + [(leo, n, p) for n, p in LEO.items()]
    if sys.argv[1:]:
        jobs = [j for j in jobs if j[1] in sys.argv[1:]]
    with ThreadPoolExecutor(8) as ex:
        for res in ex.map(lambda j: j[0](j[1], j[2]), jobs):
            print(res)
