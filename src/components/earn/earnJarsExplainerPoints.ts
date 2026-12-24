// The points, in order (keys of `earn.jars_explainer`). Checked against the maker:
// one jar per CoinJoin, offer max = the biggest jar (offers.py), output to the next
// jar (coinjoin.py `(mixdepth + 1) % count`), jar 0 rule (allow_mixdepth_zero_merge),
// all jars together (merge_all_mixdepths, maker/all_jars.py).
export const EARN_JARS_EXPLAINER_POINTS = [
  'point_one_jar',
  'point_offer_max',
  'point_next_jar',
  'point_rotation',
  'point_even_jars',
  'point_no_moves',
  'point_available',
  'point_jar0',
  'point_all_jars',
] as const
