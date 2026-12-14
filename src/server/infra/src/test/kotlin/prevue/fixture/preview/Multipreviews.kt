package prevue.fixture.preview

import androidx.compose.ui.tooling.preview.Preview

const val UI_MODE_NIGHT_YES = 0x20
const val UI_MODE_TYPE_NORMAL = 0x01

@Preview(name = "Day", fontScale = 1f)
@Preview(name = "Night", uiMode = UI_MODE_NIGHT_YES, fontScale = 1f)
annotation class DayNight

@Preview(name = "Light", device = "spec:width=891dp,height=411dp")
@Preview(name = "Dark", uiMode = UI_MODE_NIGHT_YES or UI_MODE_TYPE_NORMAL, device = "spec:width=891dp,height=411dp")
annotation class LightDarkLandscape

@Preview(name = "Tall", heightDp = 1200)
annotation class Tall

@Preview(name = "small font", fontScale = 0.5f)
@Preview(name = "large font", fontScale = 1.5f)
annotation class FontScales

@Preview(name = "phone", device = "spec:width=360dp,height=640dp,dpi=480")
@Preview(name = "tablet", device = "spec:width=1280dp,height=800dp,dpi=480")
annotation class DeviceSizes

@Preview(name = "small phone", widthDp = 320)
@Preview(name = "large phone", widthDp = 412)
annotation class PhonesL

@PhonesL
annotation class WrappedPhones

@Preview(name = "local wide")
annotation class Wide

@Preview(name = "dark theme", uiMode = UI_MODE_NIGHT_YES)
@FontScales
@DeviceSizes
annotation class Complete

class Outer {
    @Preview(name = "small phone", widthDp = 320)
    @Preview(name = "large phone", widthDp = 412)
    annotation class Phones
}
