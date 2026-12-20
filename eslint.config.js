export default [
  {
    ignores: ["node_modules/**", "runs/**"]
  },
  {
    files: ["src/**/*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module"
    },
    rules: {
      "no-unused-vars": "error",
      "no-constant-condition": "off"
    }
  }
];
