import { build } from 'esbuild';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Generates the HyperFrames scene that runs the real game: compositions/world.html in the film
 * project, with the game bundle, its stylesheet and its HUD markup inlined.
 */
const root = path.dirname(fileURLToPath(import.meta.url));
const film = path.resolve(root, '../film');

const result = await build({
  entryPoints: [path.join(root, 'src/film.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2020',
  write: false,
  legalComments: 'none',
  logLevel: 'warning'
});
const js = result.outputFiles[0].text;

const html = await readFile(path.join(root, 'index.html'), 'utf8');
let hud = html.slice(html.indexOf('<div id="hud"'), html.indexOf('<div id="codex"')).trim();
// Layout audit opt-outs for parts that are meant to leave their box: the compass tape runs past its
// masked window, and the time-of-day dial's sun sits below its horizon line.
hud = hud
  .replace('<div id="compass">', '<div id="compass" data-layout-allow-overflow>')
  .replace('<span id="tod-dial">', '<span id="tod-dial" data-layout-allow-overflow>');
let css = await readFile(path.join(root, 'src/style.css'), 'utf8');
css = css.replace(/font-family: "Avenir Next"[^;]*;/, 'font-family: "Inter", sans-serif;');
// Transitions run on the browser clock; the film sets every state from timeline time.
css = css.replace(/transition:[^;{}]*;/g, '');

const scene = `<template>
  <style>
${css}
  </style>
  <style>
    #world {
      position: absolute;
      inset: 0;
      overflow: hidden;
      background: #03090c;
      color: #eaf7f4;
      font-family: "Inter", sans-serif;
    }
    #world #view {
      position: absolute;
      inset: 0;
      width: 1920px;
      height: 1080px;
      display: block;
    }
    #world #hud {
      position: absolute;
      transform: scale(1.4);
      transform-origin: 0 0;
      width: calc(100% / 1.4);
      height: calc(100% / 1.4);
      opacity: 0;
    }
  </style>
  <div id="root" data-composition-id="world" data-width="1920" data-height="1080">
    <canvas id="view" data-layout-allow-overflow></canvas>
    ${hud}
  </div>
  <script>
    (function () {
      var V = window.VaelFilm;
      var START = V.START;
      var DURATION = V.DURATION;
      var film = null;
      window.__timelines = window.__timelines || {};
      window.__hf = window.__hf || {};
      window.__hf.buildReady = window.__hf.buildReady || {};
      // The game build is synchronous and needs the scene's canvas, which may not be in the
      // document yet when this script runs, so both are wrapped in a promise.
      function withCanvas(build) {
        var canvas = document.getElementById("view");
        if (canvas) return Promise.resolve(build(canvas));
        return new Promise(function (resolve) {
          var observer = new MutationObserver(function () {
            var el = document.getElementById("view");
            if (el) {
              observer.disconnect();
              resolve(build(el));
            }
          });
          observer.observe(document.documentElement, { childList: true, subtree: true });
        });
      }
      window.__hf.buildReady["world"] = withCanvas(function (canvas) {
        return V.create(canvas);
      }).then(function (f) {
        film = f;
        window.__vaelFilm = f;
        f.renderAt(START);
        return f;
      });
      window.addEventListener("hf-seek", function (e) {
        if (!film) return;
        var t = e.detail.time;
        if (t < START - 0.001 || t > START + DURATION + 0.001) return;
        film.renderAt(t);
      });
      window.__timelines["world"] = gsap.timeline({ paused: true });
    })();
  </script>
</template>
`;

await mkdir(path.join(film, 'compositions'), { recursive: true });
await mkdir(path.join(film, 'assets'), { recursive: true });
await writeFile(path.join(film, 'compositions/world.html'), scene);
await writeFile(path.join(film, 'assets/vael-film.min.js'), js);
await copyFile(path.join(root, 'assets/vael-title.jpg'), path.join(film, 'assets/vael-art.jpg'));
console.log('Wrote film/compositions/world.html (' + (scene.length / 1024).toFixed(0) + ' KB), film/assets/vael-film.min.js (' + (js.length / 1024).toFixed(0) + ' KB) and film/assets/vael-art.jpg');
