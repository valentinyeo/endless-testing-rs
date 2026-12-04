declare module "virtual:effect-ui-assets" {
  interface EffectUiAssetSet {
    readonly entryScript: string;
    readonly modulePreloads: readonly string[];
    readonly stylesheets: readonly string[];
  }

  const assets: Record<
    "dashboard-effect-ui" | "plan-effect-ui",
    EffectUiAssetSet
  >;

  export default assets;
}
