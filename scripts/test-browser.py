"""Check the real four-window workflow. Install Python Playwright and its Chromium first."""
import os
import socket
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

def walkthrough(base):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE') or None,
            args=['--no-sandbox', '--disable-dev-shm-usage'])
        context = browser.new_context(viewport={'width':1360,'height':900}, locale='en-GB')
        errors, pages = [], []
        for route in ['/', '/driver?as=driver-a', '/driver?as=driver-b', '/operations?as=control']:
            page = context.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(base + route)
            if not pages and os.getenv('DIRECTRIDE_TEST_DEMO_KEY'):
                page.get_by_label('Demo access key').fill(os.environ['DIRECTRIDE_TEST_DEMO_KEY'])
                page.get_by_role('button', name='Open demo').click()
                page.get_by_role('button', name='Request ride', exact=True).wait_for()
            pages.append(page)
        passenger, driver, second, operations = pages
        def button(page, name):
            return page.get_by_role('button', name=name, exact=True)
        button(passenger, 'Request ride').click()
        button(second, 'Accept job').wait_for()
        button(driver, 'Accept job').click()
        passenger.get_by_role('heading', name='Driver assigned').wait_for()
        button(second, 'Accept job').wait_for(state='detached')
        for label in ['Drive to pickup','Confirm arrival','Start waiting','Collect passenger','Start journey','Arrive at destination','Complete journey']:
            button(driver,label).click()
        button(passenger,'Make demo payment').click()
        passenger.get_by_label('Simulated result').select_option('fail')
        button(passenger,'Confirm').click()
        button(passenger,'Retry demo payment').click()
        button(passenger,'Confirm').click()
        with passenger.expect_download() as downloaded:
            button(passenger,'Download receipt').click()
        assert 'Demonstration receipt' in Path(downloaded.value.path()).read_text()
        button(operations, 'Finance').click()
        operations.get_by_text('Platform commission', exact=False).last.wait_for()
        button(operations, 'Analytics').click()
        operations.get_by_role('heading',name='Bookings by hour').wait_for()
        button(passenger,'Book a ride').click()
        passenger.set_viewport_size({'width':390,'height':844})
        button(passenger,'Request ride').wait_for()
        assert passenger.evaluate('document.documentElement.scrollWidth') == 390
        assert not errors, errors
        browser.close()
        print('PASS: four separate sessions, live offer withdrawal, journey, failed payment, retry, receipt, finance, analytics and mobile-width layout.')

def smoke():
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
    base = f'http://127.0.0.1:{port}'
    with tempfile.TemporaryDirectory() as directory:
        proc = subprocess.Popen(['node', 'services/server.ts'], cwd=ROOT,
            env=dict(os.environ, DATA_DIR=directory, PORT=str(port), DATABASE_URL='', HOST='127.0.0.1', APP_MODE='demo'))
        try:
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            for _ in range(150):
                if proc.poll() is not None:
                    raise RuntimeError('API stopped during startup')
                try:
                    with opener.open(base + '/api/health', timeout=1): break
                except OSError:
                    time.sleep(.2)
            walkthrough(base)
        finally:
            proc.terminate()
            proc.wait(timeout=20)

if __name__ == '__main__':
    if os.getenv('DIRECTRIDE_TEST_BASE_URL'):
        walkthrough(os.environ['DIRECTRIDE_TEST_BASE_URL'])
    else:
        smoke()
