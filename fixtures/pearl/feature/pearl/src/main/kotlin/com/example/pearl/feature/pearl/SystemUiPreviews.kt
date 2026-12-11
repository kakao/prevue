package com.example.pearl.feature.pearl

import android.content.res.Configuration
import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview
import com.example.pearl.core.designsystem.PearlTheme
import com.example.pearl.core.model.menu

@Preview(name = "폰 · 야간", device = "id:pixel_7", showSystemUi = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
fun PearlPhoneNightPreview() = PearlTheme { PearlScreen(PearlUiState.Content(menu)) }
