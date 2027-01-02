// The app uses code and files of the website beside it (../src, ../public), so Metro has to look there too.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const ROOT = path.join(__dirname, ".."),
  HERE = path.join(__dirname, "package.json");
const config = getDefaultConfig(__dirname);
config.watchFolders = [path.join(ROOT, "src"), path.join(ROOT, "public")];
config.resolver.assetExts.push("gz");
// The website's own packages (the Worker's) never end up in the app.
config.resolver.nodeModulesPaths = [path.join(__dirname, "node_modules")];
config.resolver.resolveRequest = (context, name, platform) => {
  // One three.js, the WebGPU one, for the app's code and the website's.
  if (name === "three") name = "three/webgpu";
  if (!name.startsWith("."))
    return context.resolveRequest(
      {
        ...context,
        originModulePath: context.originModulePath.startsWith(ROOT + "/src") ? HERE : context.originModulePath,
      },
      name,
      platform,
    );
  try {
    return context.resolveRequest(context, name, platform);
  } catch (e) {
    // The website's TypeScript files import each other as .js.
    if (name.endsWith(".js")) return context.resolveRequest(context, name.slice(0, -3), platform);
    throw e;
  }
};
module.exports = config;
