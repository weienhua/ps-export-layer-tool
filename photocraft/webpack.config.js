const path = require("path");
const webpack = require("webpack");
const { VueLoaderPlugin } = require("vue-loader");
const CopyWebpackPlugin = require("copy-webpack-plugin");

module.exports = (env, argv) => {
  const isProduction = argv && argv.mode === "production";
  return {
    mode: isProduction ? "production" : "development",
    entry: path.resolve(__dirname, "../src/main.ts"),
    output: {
      path: path.resolve(__dirname, "dist"),
      filename: "bundle.js",
    },
    module: {
      rules: [
        { test: /\.vue$/, use: "vue-loader" },
        {
          test: /\.ts$/,
          use: {
            loader: "ts-loader",
            options: {
              appendTsSuffixTo: [/\.vue$/],
              transpileOnly: true,
              configFile: path.resolve(__dirname, "../tsconfig.json"),
            },
          },
          exclude: /node_modules/,
        },
        { test: /\.css$/, use: ["style-loader", "css-loader"] },
      ],
    },
    resolve: {
      extensions: [".ts", ".vue", ".js"],
      alias: { vue$: "vue/dist/vue.esm-bundler.js" },
      modules: [path.resolve(__dirname, "node_modules"), path.resolve(__dirname, "../node_modules")],
    },
    plugins: [
      new VueLoaderPlugin(),
      new CopyWebpackPlugin({
        patterns: [{ from: path.resolve(__dirname, "index.html"), to: "index.html" }],
      }),
      new webpack.DefinePlugin({
        __DEBUG__: JSON.stringify(!isProduction),
        __VUE_OPTIONS_API__: JSON.stringify(true),
        __VUE_PROD_DEVTOOLS__: JSON.stringify(false),
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: JSON.stringify(false),
      }),
    ],
    devtool: isProduction ? false : "source-map",
    optimization: { minimize: false },
  };
};
