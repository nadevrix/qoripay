import { Composition } from "remotion";
import { Pitch, TOTAL_FRAMES } from "./Pitch";

export const Root = () => (
  <Composition id="QoriPayPitch" component={Pitch} durationInFrames={TOTAL_FRAMES} fps={30} width={1920} height={1080} />
);
