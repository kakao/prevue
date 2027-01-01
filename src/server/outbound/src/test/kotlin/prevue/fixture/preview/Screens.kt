package prevue.fixture.preview

import androidx.compose.ui.tooling.preview.Devices
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.Preview as P

@Preview("Post screen navrail", device = Devices.PIXEL_C)
@Preview("Post screen navrail (dark)", uiMode = UI_MODE_NIGHT_YES or UI_MODE_TYPE_NORMAL, device = Devices.PIXEL_C)
fun NavRail() = Unit

@DayNight
fun Home() = Unit

@Complete
fun Card() = Unit

@LightDarkLandscape
@Tall
fun Both() = Unit

@P(name = "aliased", widthDp = 200)
fun Aliased() = Unit
