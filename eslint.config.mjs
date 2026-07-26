import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

/** @type {import('eslint').Linter.Config[]} */
export default [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "out/**",
      "next-env.d.ts",
      // Read-only copy of the Figma Make export, kept purely so that
      // scripts/parity-check.mjs can diff against it. Not part of the build.
      "reference/**",
    ],
  },
  ...coreWebVitals,
  ...typescript,

  {
    rules: {
      // Plain <img> is deliberate throughout: next/image wraps and re-sizes
      // images, which would change the rendered DOM. See README.
      "@next/next/no-img-element": "off",
      // This rule is a Pages Router heuristic. A <link> in the App Router root
      // layout applies to every route, so the warning does not apply here.
      "@next/next/no-page-custom-font": "off",
      // Config files legitimately export anonymous objects.
      "import/no-anonymous-default-export": "off",
    },
  },

  {
    // src/app/App.tsx is a faithful port of the Figma Make export. It is
    // intentionally NOT refactored, so that its rendered output stays identical
    // to the reference. The rules below flag pre-existing patterns in that
    // source; silencing them here keeps the signal-to-noise ratio useful
    // without editing behaviour. Unused-variable warnings are left ON as a
    // to-do list for whoever cleans this file up later.
    files: ["src/app/App.tsx"],
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react/no-unescaped-entities": "off",
    },
  },

  {
    // Vendored shadcn/ui primitives, carried over from the export byte-for-byte
    // and unmodified. Not linted against this project's standards.
    files: ["src/app/components/ui/**", "src/app/components/figma/**"],
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/purity": "off",
      "react/no-unescaped-entities": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-empty-object-type": "off",
    },
  },
];
