package com.example.pearl.feature.pearl

import androidx.compose.material3.adaptive.ExperimentalMaterial3AdaptiveApi
import androidx.compose.material3.adaptive.layout.AnimatedPane
import androidx.compose.material3.adaptive.layout.ListDetailPaneScaffold
import androidx.compose.material3.adaptive.layout.ListDetailPaneScaffoldRole
import androidx.compose.material3.adaptive.navigation.NavigableListDetailPaneScaffold
import androidx.compose.material3.adaptive.navigation.ThreePaneScaffoldNavigator
import androidx.compose.material3.adaptive.navigation.rememberListDetailPaneScaffoldNavigator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.tooling.preview.Preview
import com.example.pearl.core.designsystem.PearlTheme
import com.example.pearl.core.model.Drink
import com.example.pearl.core.model.menu
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3AdaptiveApi::class)
@Composable
fun AdaptiveScaffoldPearl() {
    val navigator = rememberListDetailPaneScaffoldNavigator<Int>()
    val scope = rememberCoroutineScope()
    val drink = shownDrink(navigator)
    ListDetailPaneScaffold(
        directive = navigator.scaffoldDirective,
        value = navigator.scaffoldValue,
        listPane = {
            AnimatedPane {
                DrinkFilterScreen(selected = drink, onSelect = { scope.launch { navigator.navigateTo(ListDetailPaneScaffoldRole.Detail, it.id) } })
            }
        },
        detailPane = {
            AnimatedPane {
                DrinkDetailScreen(drink, onBack = { scope.launch { navigator.navigateBack() } })
            }
        },
    )
}

@OptIn(ExperimentalMaterial3AdaptiveApi::class)
@Composable
fun NavigableScaffoldPearl() {
    val navigator = rememberListDetailPaneScaffoldNavigator<Int>()
    val scope = rememberCoroutineScope()
    val drink = shownDrink(navigator)
    NavigableListDetailPaneScaffold(
        navigator = navigator,
        listPane = {
            AnimatedPane {
                DrinkFilterScreen(selected = drink, onSelect = { scope.launch { navigator.navigateTo(ListDetailPaneScaffoldRole.Detail, it.id) } })
            }
        },
        detailPane = {
            AnimatedPane {
                DrinkDetailScreen(drink, onBack = { scope.launch { navigator.navigateBack() } })
            }
        },
    )
}

@OptIn(ExperimentalMaterial3AdaptiveApi::class)
private fun shownDrink(navigator: ThreePaneScaffoldNavigator<Int>): Drink =
    menu.first { it.id == (navigator.currentDestination?.contentKey ?: menu[0].id) }

@Preview(showBackground = true, widthDp = 411, heightDp = 891)
@Composable
fun AdaptiveScaffoldPearlPreview() = PearlTheme { AdaptiveScaffoldPearl() }

@Preview(showBackground = true, widthDp = 411, heightDp = 891)
@Composable
fun NavigableScaffoldPearlPreview() = PearlTheme { NavigableScaffoldPearl() }
