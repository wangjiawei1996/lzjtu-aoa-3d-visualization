import puppeteer from "puppeteer-core";

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  timeout: 120000,
  userDataDir: "/private/tmp/aoa-3d-chrome-profile",
  args: [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--remote-debugging-port=0",
    "--use-gl=angle"
  ]
});

const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 920, deviceScaleFactor: 1 });
await page.goto("http://127.0.0.1:5177", { waitUntil: "networkidle0" });
await new Promise((resolve) => setTimeout(resolve, 1800));

const desktop = await page.evaluate(() => {
  const canvas = document.querySelector("#scene");
  const rect = canvas.getBoundingClientRect();
  const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
  let brightPixels = 0;
  if (gl) {
    const pixels = new Uint8Array(120 * 120 * 4);
    gl.readPixels(0, 0, 120, 120, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 24) brightPixels += 1;
    }
  }
  return {
    title: document.title,
    canvasWidth: Math.round(rect.width),
    canvasHeight: Math.round(rect.height),
    brightPixels,
    tn: document.querySelector("#tnMetric").textContent,
    alarm: document.querySelector("#alarmPill").textContent
  };
});

await page.screenshot({ path: "preview-desktop.png", fullPage: true });

await page.click("#faultButton");
await new Promise((resolve) => setTimeout(resolve, 400));
const fault = await page.evaluate(() => ({
  tn: document.querySelector("#tnMetric").textContent,
  alarm: document.querySelector("#alarmPill").textContent,
  score: document.querySelector("#scoreValue").textContent
}));

await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await new Promise((resolve) => setTimeout(resolve, 1000));
await page.screenshot({ path: "preview-mobile.png", fullPage: true });
const mobile = await page.evaluate(() => {
  const scene = document.querySelector(".scene-wrap").getBoundingClientRect();
  return { sceneWidth: Math.round(scene.width), sceneHeight: Math.round(scene.height) };
});

await browser.close();

console.log(JSON.stringify({ desktop, fault, mobile }, null, 2));
