package com.tuxunguess.android.ui

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

/**
 * TuxunGuess 0.4.0 主题：照 Beta 样板（beta-m2e-project/MEMORY.md §四）。
 * MaterialExpressiveTheme + MotionScheme.expressive()；色值只出现在这里，
 * UI 代码只用 MaterialTheme.colorScheme / shapes token。
 * 配色低饱和蓝灰（去 AI 味口径），夸张靠官方动效/形状/字阶。
 */
private fun lightScheme(): ColorScheme = lightColorScheme(
    primary = Color(0xFF3D5A76),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFD3E4F5),
    onPrimaryContainer = Color(0xFF0B1D2C),
    secondary = Color(0xFF54626E),
    secondaryContainer = Color(0xFFD8E4EC),
    onSecondaryContainer = Color(0xFF111D24),
    tertiary = Color(0xFF5F5B6B),
    tertiaryContainer = Color(0xFFE5DEF0),
    onTertiaryContainer = Color(0xFF1D1929),
    error = Color(0xFFBA1A1A),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFFDAD6),
    onErrorContainer = Color(0xFF410002),
    background = Color(0xFFF4F6F8),
    surface = Color(0xFFF4F6F8),
    surfaceContainerLow = Color(0xFFEFF2F5),
    surfaceContainer = Color(0xFFE8ECEF),
    surfaceContainerHigh = Color(0xFFE0E5E9),
    surfaceContainerHighest = Color(0xFFD8DEE3),
    onSurface = Color(0xFF191C1E),
    onSurfaceVariant = Color(0xFF43484C),
    outline = Color(0xFF73787C),
)

private fun darkScheme(): ColorScheme = darkColorScheme(
    primary = Color(0xFFA8C7E0),
    onPrimary = Color(0xFF0F3049),
    primaryContainer = Color(0xFF274A63),
    onPrimaryContainer = Color(0xFFD3E4F5),
    secondary = Color(0xFFBCC8D1),
    secondaryContainer = Color(0xFF3D4A53),
    onSecondaryContainer = Color(0xFFD8E4EC),
    tertiary = Color(0xFFC9C2DC),
    tertiaryContainer = Color(0xFF474358),
    onTertiaryContainer = Color(0xFFE5DEF0),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    errorContainer = Color(0xFF93000A),
    onErrorContainer = Color(0xFFFFDAD6),
    background = Color(0xFF14181C),
    surface = Color(0xFF14181C),
    surfaceContainerLow = Color(0xFF191E23),
    surfaceContainer = Color(0xFF1E242A),
    surfaceContainerHigh = Color(0xFF282F36),
    surfaceContainerHighest = Color(0xFF333B43),
    onSurface = Color(0xFFE1E4E7),
    onSurfaceVariant = Color(0xFFC2C8CC),
    outline = Color(0xFF8C9297),
)

/** Expressive 形状档（同 Beta AppShapes）：只用 shapes token。 */
val AppShapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(20.dp),
    largeIncreased = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(28.dp),
    extraLargeIncreased = RoundedCornerShape(36.dp),
    extraExtraLarge = RoundedCornerShape(44.dp),
)

@Composable
fun TuxunGuessTheme(
    themeMode: String = "system",
    dynamicColor: Boolean = true,
    highContrast: Boolean = false, // 0.10.71 L5
    content: @Composable () -> Unit,
) {
    val dark = when (themeMode) {
        "light" -> false
        "dark" -> true
        else -> isSystemInDarkTheme()
    }
    val context = LocalContext.current
    val colorScheme: ColorScheme = when {
        highContrast && dark -> darkScheme().copy(
            background = Color(0xFF000000), surface = Color(0xFF000000),
            onSurface = Color(0xFFFFFFFF), onSurfaceVariant = Color(0xFFE8E8E8),
            surfaceContainerLow = Color(0xFF141414),
            surfaceContainer = Color(0xFF1E1E1E),
            primary = Color(0xFFBFE0FF), outline = Color(0xFFC8C8C8),
        )
        highContrast -> lightScheme().copy(
            background = Color(0xFFFFFFFF), surface = Color(0xFFFFFFFF),
            onSurface = Color(0xFF000000), onSurfaceVariant = Color(0xFF222222),
            surfaceContainerLow = Color(0xFFF0F0F0),
            surfaceContainer = Color(0xFFE4E4E4),
            primary = Color(0xFF0B3D66), outline = Color(0xFF444444),
        )
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
            if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        dark -> darkScheme()
        else -> lightScheme()
    }
    MaterialExpressiveTheme(
        colorScheme = colorScheme,
        motionScheme = MotionScheme.expressive(),
        shapes = AppShapes,
        content = content,
    )
}
