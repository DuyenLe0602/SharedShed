// Reuse the repository's installed TypeScript lint tooling; no runtime dependency.
module.exports = [
  ...require("../frontend/eslint.config.js"),
  { files: ["src/**/*.ts"], languageOptions: { globals: { FirebaseFirestore: "readonly", process: "readonly" } },
    settings: { react: { version: require("../frontend/node_modules/react/package.json").version } } },
];
