export interface Network {
  readonly lcd: string;
  readonly juris: { readonly staking: string; readonly token: string };
}

/** Built-in networks by chain id. */
export const NETWORKS: Readonly<Record<string, Network>> = Object.freeze({
  "columbus-5": Object.freeze({
    lcd: "https://tc-lcd.luncgoblins.com",
    juris: Object.freeze({
      staking: "terra1rta0rnaxz9ww6hnrj9347vdn66gkgxcmcwgpm2jj6qulv8adc52s95qa5y",
      token: "terra1vhgq25vwuhdhn9xjll0rhl2s67jzw78a4g2t78y5kz89q9lsdskq2pxcj2",
    }),
  }),
});
