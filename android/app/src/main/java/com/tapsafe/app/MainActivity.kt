package com.tapsafe.app

import android.Manifest
import android.graphics.BitmapFactory
import android.os.Bundle
import android.util.Size
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import kotlinx.coroutines.CompletableDeferred
import androidx.activity.compose.setContent
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.google.firebase.Firebase
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.initialize
import com.tapsafe.app.logic.CurrencyNames
import com.tapsafe.app.logic.Tone
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {
    private val vm: ScanViewModel by viewModels()
    private var pendingPermissions: CompletableDeferred<Map<String, Boolean>>? = null
    private val permissionLauncher = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        pendingPermissions?.complete(result)
        pendingPermissions = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Someone who can't see the screen won't touch it, so it would time out in the middle of a check and TapSafe would stop talking.
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        vm.requestPermissions = { wanted ->
            val d = CompletableDeferred<Map<String, Boolean>>()
            pendingPermissions = d
            permissionLauncher.launch(wanted.toTypedArray())
            d.await()
        }
        Firebase.initialize(this)
        // App Check is required by the hackathon rules. The debug provider is accepted for submissions: its token is registered in the Firebase console.
        Firebase.appCheck.installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())
        setContent { TapSafeTheme { Screen(vm) } }
        // The app talks first: nobody has to find a button. Tests that feed a photo skip the greeting.
        if (!(BuildConfig.DEBUG && (intent?.hasExtra("testImage") == true || intent?.hasExtra("helper") == true))) vm.autoStart()
        handleTestIntent(intent)
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        // Opening TapSafe again (for example "Hey Google, open TapSafe") starts a fresh check.
        if (!(BuildConfig.DEBUG && (intent.hasExtra("testImage") || intent.hasExtra("helper"))) && !vm.running) vm.startGuided()
        handleTestIntent(intent)
    }

    override fun onStop() {
        super.onStop()
        // Never keep talking, listening or watching with the camera while the app is out of view.
        vm.pause()
    }

    /**
     * Debug builds only: lets a test feed a photo from the app's own private folder, so tests never touch the gallery.
     * adb shell am start -n com.tapsafe.app/.MainActivity --es testImage name.png --es expected 180
     */
    private fun handleTestIntent(intent: android.content.Intent?) {
        if (!BuildConfig.DEBUG) return
        if (intent?.hasExtra("helper") == true) {
            vm.testHelper(intent.getStringExtra("expected") ?: "", intent.getStringExtra("currency"))
            return
        }
        val name = intent?.getStringExtra("testImage") ?: return
        val file = java.io.File(filesDir, "test/$name")
        val bmp = BitmapFactory.decodeFile(file.path) ?: return
        vm.testRead(bmp, intent.getStringExtra("expected") ?: "", intent.getStringExtra("currency"))
    }
}

private val Blue = Color(0xFF0B5FFF)

@Composable
private fun TapSafeTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = lightColorScheme(primary = Blue, onPrimary = Color.White, background = Color(0xFFFAFAFA)), content = content)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Screen(vm: ScanViewModel) {
    val context = LocalContext.current
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            val bmp = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) }
            if (bmp != null) vm.readPicked(bmp)
        }
    }

    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).statusBarsPadding().navigationBarsPadding().padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text("TapSafe", fontSize = 32.sp, fontWeight = FontWeight.Bold, modifier = Modifier.semantics { heading() })

            // TapSafe speaks everything itself, so this card is for a sighted helper. It is not a live region: with TalkBack on,
            // that would read every line twice.
            Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (vm.listening) Text("Listening… speak now", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = Blue)
                    Text(vm.status, fontSize = 20.sp)
                }
            }

            if (vm.needConsentButtons) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
                    BigButton("Yes, allow", Modifier.weight(1f)) { vm.answerConsent(true) }
                    BigButton("No", Modifier.weight(1f), primary = false) { vm.answerConsent(false) }
                }
            }

            if (vm.cameraOn) {
                CameraBox(vm)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
                    if (vm.torchSupported) BigButton(if (vm.torchOn) "Light off" else "Light on", Modifier.weight(1f), primary = false) { vm.setTorch(!vm.torchOn) }
                    BigButton("Stop", Modifier.weight(1f), primary = false) { vm.stopEverything() }
                }
            } else if (vm.running) {
                BigButton("Stop", Modifier.fillMaxWidth(), primary = false) { vm.stopEverything() }
            } else {
                BigButton("Start. Check a card machine", Modifier.fillMaxWidth(), enabled = !vm.busy) { vm.startGuided() }
            }

            vm.outcome?.let { o ->
                val color = when (o.tone) { Tone.OK -> Color(0xFF0A7A3D); Tone.ALERT -> Color(0xFFC62828); Tone.INFO -> Blue }
                Card(Modifier.fillMaxWidth(), border = BorderStroke(3.dp, color), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(o.headline, fontSize = 24.sp, fontWeight = FontWeight.Bold, color = color)
                        Text(o.detail, fontSize = 17.sp)
                    }
                }
            }

            BigButton("Someone is reading it to me", Modifier.fillMaxWidth(), primary = vm.helpNeeded, enabled = !vm.busy && !vm.listening) { vm.helperReads() }
            BigButton("Pick a photo", Modifier.fillMaxWidth(), primary = false, enabled = !vm.busy) {
                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            }

            // For a sighted helper: the amount and currency TapSafe understood from what was said. It can be corrected here.
            Text("The amount you expect to pay", fontSize = 18.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.semantics { heading() })
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = vm.expectedText, onValueChange = { vm.expectedText = it },
                    label = { Text("Amount, for example 180 or 642.50") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true, modifier = Modifier.weight(1f),
                )
                CurrencyPicker(vm.expectedCurrency) { vm.expectedCurrency = it }
            }
            Text(
                "TapSafe reads a card machine's screen and tells you what it shows. It can make mistakes: when the amount matters, ask the cashier to read it out as well.",
                fontSize = 13.sp, color = Color(0xFF555555),
            )
        }
    }
}

@Composable
private fun BigButton(text: String, modifier: Modifier = Modifier, primary: Boolean = true, enabled: Boolean = true, onClick: () -> Unit) {
    val colors = if (primary) ButtonDefaults.buttonColors() else ButtonDefaults.outlinedButtonColors()
    if (primary) Button(onClick, modifier.heightIn(min = 64.dp), enabled = enabled, colors = colors, shape = MaterialTheme.shapes.large) { Text(text, fontSize = 20.sp, fontWeight = FontWeight.SemiBold) }
    else OutlinedButton(onClick, modifier.heightIn(min = 64.dp), enabled = enabled, shape = MaterialTheme.shapes.large) { Text(text, fontSize = 20.sp, fontWeight = FontWeight.SemiBold) }
}

@Composable
private fun CurrencyPicker(current: String, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        OutlinedButton({ open = true }, Modifier.heightIn(min = 56.dp)) { Text(current, fontSize = 18.sp) }
        DropdownMenu(open, { open = false }) {
            CurrencyNames.SUPPORTED.forEach { code ->
                DropdownMenuItem(text = { Text("$code · ${CurrencyNames.words(code).label}") }, onClick = { onPick(code); open = false })
            }
        }
    }
}

/** A small live preview. It matters to a sighted helper; the person using TapSafe is guided by voice and beeps. */
@Composable
private fun CameraBox(vm: ScanViewModel) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val executor = remember { Executors.newSingleThreadExecutor() }
    DisposableEffect(Unit) { onDispose { executor.shutdown() } }
    AndroidView(
        modifier = Modifier.fillMaxWidth().height(280.dp).clip(MaterialTheme.shapes.large).background(Color.Black),
        factory = { c ->
            PreviewView(c).also { pv ->
                val future = ProcessCameraProvider.getInstance(c)
                future.addListener({
                    val provider = future.get()
                    val preview = Preview.Builder().build().also { it.surfaceProvider = pv.surfaceProvider }
                    val analysis = ImageAnalysis.Builder()
                        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                        .setResolutionSelector(
                            ResolutionSelector.Builder()
                                .setResolutionStrategy(ResolutionStrategy(Size(1280, 960), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER))
                                .build(),
                        )
                        .build().also { it.setAnalyzer(executor, vm.analyzer) }
                    provider.unbindAll()
                    val cam: Camera = provider.bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
                    vm.onCamera(cam)
                }, ContextCompat.getMainExecutor(c))
            }
        },
        onRelease = { runCatching { ProcessCameraProvider.getInstance(context).get().unbindAll() } },
    )
}
