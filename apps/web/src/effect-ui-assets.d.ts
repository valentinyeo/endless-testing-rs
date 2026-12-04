declare module "virtual:effect-ui-assets" {
  interface EffectUiAssetSet {
    readonly entryScript: string;
    readonly modulePreloads: ReadonlyArray<string>;
    readonly stylesheets: ReadonlyArray<string>;
  }

  const assets: Record<
    "dashboard-effect-ui" | "plan-effect-ui",
    EffectUiAssetSet
  >;

  export default assets;
}
