extends Node3D

const PLAYER_SCRIPT = preload("res://scripts/player.gd")
const ENEMY_SCRIPT = preload("res://scripts/enemy.gd")

const EPILOG_MAP := "res://assets/maps/epilog-map-demo.glb"
const KATZENELNBOGEN_MAP := "res://assets/maps/katzenelnbogen-v5-optimized.glb.gz"
const KIKO_V5 := "res://assets/characters/kiko-v5.glb"
const KIKO_FALLBACK := "res://assets/characters/kiko-player.glb"
const DROWNED_MODEL := "res://assets/characters/drowned.glb"

const WALKABLE_PATTERN := "road|straße|strasse|asphalt|fahrbahn|sidewalk|gehweg|boden|ground|plane|grass|gras|wiese|schotter|gravel|parkplatz|snow|floor|stair|step|treppe|stufe|ramp|platform|podest"
const COLLISION_PATTERN := "kollision|collision"
const WALL_PATTERN := "haus|house|building|wall|wand|mauer|burg|castle|fence|zaun|gate|tunnel|barrier"

var _runtime: Node3D
var _player: CharacterBody3D
var _enemy: CharacterBody3D
var _ui_layer: CanvasLayer
var _ui_root: Control
var _health_bar: ProgressBar
var _health_label: Label
var _inventory_label: Label
var _selected_map := "epilog"
var _selected_difficulty := "normal"
var _map_option: OptionButton
var _difficulty_option: OptionButton
var _inventory_open := false
var _paused := false
var _environment: Environment
var _sfx_player: AudioStreamPlayer
var _loading := false

func _ready() -> void:
	_register_input()
	_create_environment()
	_create_ui()
	_show_main_menu()

func _process(_delta: float) -> void:
	if _player == null or _paused or _loading or _inventory_open:
		return
	if Input.is_action_just_pressed("inventory"):
		_toggle_inventory()
	if Input.is_action_just_pressed("map"):
		_show_map_note()

func _register_input() -> void:
	_add_key_action("move_forward", [KEY_W, KEY_UP])
	_add_key_action("move_back", [KEY_S, KEY_DOWN])
	_add_key_action("move_left", [KEY_A, KEY_LEFT])
	_add_key_action("move_right", [KEY_D, KEY_RIGHT])
	_add_key_action("run", [KEY_SHIFT])
	_add_key_action("sneak", [KEY_CTRL])
	_add_key_action("flashlight", [KEY_F])
	_add_key_action("use_medkit", [KEY_Q])
	_add_key_action("inventory", [KEY_I])
	_add_key_action("map", [KEY_M])
	_add_key_action("pause", [KEY_ESCAPE])
	_add_pad_axis("move_left", JOY_AXIS_LEFT_X, -1.0)
	_add_pad_axis("move_right", JOY_AXIS_LEFT_X, 1.0)
	_add_pad_axis("move_forward", JOY_AXIS_LEFT_Y, -1.0)
	_add_pad_axis("move_back", JOY_AXIS_LEFT_Y, 1.0)
	_add_pad_button("pause", JOY_BUTTON_START)
	_add_pad_button("inventory", JOY_BUTTON_Y)
	_add_pad_button("flashlight", JOY_BUTTON_X)
	_add_pad_button("use_medkit", JOY_BUTTON_A)

func _add_key_action(action_name: String, key_codes: Array) -> void:
	if not InputMap.has_action(action_name):
		InputMap.add_action(action_name)
	for key_code in key_codes:
		var event := InputEventKey.new()
		event.physical_keycode = key_code
		InputMap.action_add_event(action_name, event)

func _add_pad_axis(action_name: String, axis: int, value: float) -> void:
	var event := InputEventJoypadMotion.new()
	event.axis = axis
	event.axis_value = value
	InputMap.action_add_event(action_name, event)

func _add_pad_button(action_name: String, button_index: int) -> void:
	var event := InputEventJoypadButton.new()
	event.button_index = button_index
	InputMap.action_add_event(action_name, event)

func _create_environment() -> void:
	var world := WorldEnvironment.new()
	world.name = "FogEnvironment"
	_environment = Environment.new()
	_environment.background_mode = Environment.BG_COLOR
	_environment.background_color = Color(0.24, 0.25, 0.28)
	_environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	_environment.ambient_light_color = Color(0.48, 0.49, 0.53)
	_environment.ambient_light_energy = 0.55
	_environment.fog_enabled = true
	_environment.fog_light_color = Color(0.53, 0.55, 0.59)
	_environment.fog_density = 0.022
	_environment.fog_sky_affect = 0.0
	world.environment = _environment
	add_child(world)

	var key_light := DirectionalLight3D.new()
	key_light.name = "OvercastMoonlight"
	key_light.rotation_degrees = Vector3(-48.0, -28.0, 0.0)
	key_light.light_color = Color(0.72, 0.75, 0.82)
	key_light.light_energy = 0.42
	key_light.shadow_enabled = false
	add_child(key_light)

func _create_ui() -> void:
	_ui_layer = CanvasLayer.new()
	_ui_layer.name = "NativeUI"
	add_child(_ui_layer)
	_ui_root = Control.new()
	_ui_root.name = "Screen"
	_ui_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_ui_root.process_mode = Node.PROCESS_MODE_ALWAYS
	_ui_layer.add_child(_ui_root)

func _clear_ui() -> void:
	for child in _ui_root.get_children():
		child.queue_free()

func _add_backdrop(dim: float = 0.56) -> void:
	var image := TextureRect.new()
	image.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	image.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	image.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	var texture := load("res://assets/ui/start-menu.jpg") as Texture2D
	if texture != null:
		image.texture = texture
	image.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ui_root.add_child(image)

	var shade := ColorRect.new()
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.color = Color(0.015, 0.018, 0.025, dim)
	shade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ui_root.add_child(shade)

func _make_panel() -> VBoxContainer:
	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_ui_root.add_child(center)

	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(430.0, 310.0)
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.025, 0.027, 0.034, 0.92)
	style.border_color = Color(0.48, 0.43, 0.39, 0.78)
	style.set_border_width_all(1)
	style.set_corner_radius_all(2)
	style.content_margin_left = 28.0
	style.content_margin_right = 28.0
	style.content_margin_top = 24.0
	style.content_margin_bottom = 24.0
	panel.add_theme_stylebox_override("panel", style)
	center.add_child(panel)

	var stack := VBoxContainer.new()
	stack.alignment = BoxContainer.ALIGNMENT_CENTER
	stack.add_theme_constant_override("separation", 13)
	panel.add_child(stack)
	return stack

func _make_title(stack: VBoxContainer, title: String, subtitle: String = "") -> void:
	var heading := Label.new()
	heading.text = title
	heading.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	heading.add_theme_color_override("font_color", Color(0.91, 0.86, 0.79))
	heading.add_theme_font_size_override("font_size", 29)
	stack.add_child(heading)
	if not subtitle.is_empty():
		var sub := Label.new()
		sub.text = subtitle
		sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		sub.add_theme_color_override("font_color", Color(0.67, 0.62, 0.57))
		sub.add_theme_font_size_override("font_size", 11)
		stack.add_child(sub)

func _make_button(stack: VBoxContainer, caption: String, callback: Callable) -> Button:
	var button := Button.new()
	button.text = caption
	button.custom_minimum_size = Vector2(300.0, 43.0)
	button.focus_mode = Control.FOCUS_ALL
	button.add_theme_font_size_override("font_size", 15)
	button.add_theme_color_override("font_color", Color(0.87, 0.83, 0.78))
	button.add_theme_stylebox_override("normal", _button_style(Color(0.08, 0.08, 0.09, 0.94)))
	button.add_theme_stylebox_override("hover", _button_style(Color(0.20, 0.13, 0.12, 0.98)))
	button.add_theme_stylebox_override("pressed", _button_style(Color(0.30, 0.15, 0.12, 1.0)))
	button.pressed.connect(callback)
	stack.add_child(button)
	return button

func _button_style(color: Color) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = color
	style.border_color = Color(0.46, 0.40, 0.36, 0.72)
	style.set_border_width_all(1)
	style.set_corner_radius_all(1)
	style.content_margin_left = 12.0
	style.content_margin_right = 12.0
	return style

func _show_main_menu() -> void:
	_paused = false
	get_tree().paused = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	_clear_ui()
	_add_backdrop(0.48)
	var stack := _make_panel()
	_make_title(stack, "SECRET TALES", "A NATIVE SURVIVAL HORROR TEST BUILD")
	_make_button(stack, "NEUES SPIEL", _show_chapter_menu)
	_make_button(stack, "BEENDEN", _quit_game)

func _show_chapter_menu() -> void:
	_clear_ui()
	_add_backdrop(0.60)
	var stack := _make_panel()
	_make_title(stack, "KAPITEL WÄHLEN", "GODOT PORT · TESTVERSION")

	var map_label := Label.new()
	map_label.text = "SPIELWELT"
	stack.add_child(map_label)
	_map_option = OptionButton.new()
	_map_option.add_item("EPILOG – TESTKARTE", 0)
	_map_option.add_item("KAPITEL 1 – KATZENELNBOGEN V5", 1)
	_map_option.select(0 if _selected_map == "epilog" else 1)
	stack.add_child(_map_option)

	var difficulty_label := Label.new()
	difficulty_label.text = "SCHWIERIGKEIT"
	stack.add_child(difficulty_label)
	_difficulty_option = OptionButton.new()
	_difficulty_option.add_item("EINFACH", 0)
	_difficulty_option.add_item("NORMAL", 1)
	_difficulty_option.add_item("SCHWER", 2)
	_difficulty_option.select(1)
	stack.add_child(_difficulty_option)

	_make_button(stack, "KARTE LADEN", _start_selected_map)
	_make_button(stack, "ZURÜCK", _show_main_menu)

func _start_selected_map() -> void:
	_selected_map = "epilog" if _map_option.selected == 0 else "katzenelnbogen"
	_selected_difficulty = ["easy", "normal", "hard"][_difficulty_option.selected]
	_load_game()

func _show_loading(message: String) -> void:
	_clear_ui()
	var shade := ColorRect.new()
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.color = Color(0.015, 0.018, 0.025, 1.0)
	_ui_root.add_child(shade)
	var label := Label.new()
	label.text = message
	label.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	label.position -= Vector2(190.0, 20.0)
	label.custom_minimum_size = Vector2(380.0, 40.0)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.add_theme_font_size_override("font_size", 18)
	label.add_theme_color_override("font_color", Color(0.88, 0.83, 0.77))
	_ui_root.add_child(label)

func _load_game() -> void:
	if _loading:
		return
	_loading = true
	_inventory_open = false
	_show_loading("WELT WIRD GELADEN …")
	await get_tree().process_frame
	_clear_gameplay()

	var map_path := EPILOG_MAP if _selected_map == "epilog" else KATZENELNBOGEN_MAP
	var map_instance := _load_gltf(map_path, _selected_map == "katzenelnbogen")
	if map_instance == null:
		_loading = false
		_show_load_error("Die Karte konnte nicht geladen werden: " + map_path)
		return

	_runtime = Node3D.new()
	_runtime.name = "RuntimeWorld"
	add_child(_runtime)
	_runtime.add_child(map_instance)
	map_instance.name = "EpilogMap" if _selected_map == "epilog" else "KatzenelnbogenV5"

	var spawn := _find_spawn(map_instance)
	var collision_count := _build_map_collisions(map_instance)
	if collision_count == 0:
		_add_fallback_ground(map_instance, spawn)

	_player = CharacterBody3D.new()
	_player.set_script(PLAYER_SCRIPT)
	_runtime.add_child(_player)
	_player.global_position = map_instance.to_global(spawn)
	_player.configure(_selected_difficulty)
	_player.health_changed.connect(_on_health_changed)
	_player.died.connect(_on_player_died)
	_player.pause_requested.connect(_toggle_pause)
	_player.inventory_changed.connect(_on_inventory_changed)
	_load_player_model()

	if _selected_map == "katzenelnbogen":
		_spawn_enemy(map_instance.to_global(spawn + Vector3(8.0, 0.0, 4.5)))

	_loading = false
	_build_hud()
	_player.set_mouse_capture(true)
	_play_sfx("res://assets/audio/sfx/door-open.wav", -12.0)

func _load_gltf(path: String, compressed: bool) -> Node3D:
	if not FileAccess.file_exists(path):
		push_error("Missing map asset: " + path)
		return null
	var bytes := FileAccess.get_file_as_bytes(path)
	if bytes.is_empty():
		push_error("Map file is empty: " + path)
		return null
	if compressed:
		bytes = bytes.decompress_dynamic(512 * 1024 * 1024, FileAccess.COMPRESSION_GZIP)
		if bytes.is_empty():
			push_error("GZIP decompression failed: " + path)
			return null

	var document := GLTFDocument.new()
	var state := GLTFState.new()
	var error := document.append_from_buffer(bytes, path.get_base_dir(), state)
	if error != OK:
		push_error("glTF import failed (%s): %s" % [error, path])
		return null
	var generated := document.generate_scene(state)
	if generated == null:
		push_error("Could not instantiate GLB scene: " + path)
	return generated

func _load_player_model() -> void:
	var model_path := KIKO_V5 if ResourceLoader.exists(KIKO_V5) else KIKO_FALLBACK
	var packed_scene := load(model_path) as PackedScene
	if packed_scene == null:
		push_warning("Kiko model could not be imported. The player capsule will remain visible for testing.")
		return
	var visual := packed_scene.instantiate() as Node3D
	if visual != null:
		_player.setup_visual(visual)

func _find_spawn(map_root: Node3D) -> Vector3:
	var nodes := map_root.find_children("*", "Node3D", true, false)
	for node in nodes:
		if "spawn" in String(node.name).to_lower():
			return map_root.to_local((node as Node3D).global_position)
	if _selected_map == "epilog":
		return Vector3(174.6, 0.12, 156.98)
	return Vector3(-179.98, 0.0, -56.38)

func _build_map_collisions(map_root: Node3D) -> int:
	var meshes := map_root.find_children("*", "MeshInstance3D", true, false)
	var built := 0
	for candidate in meshes:
		var mesh_instance := candidate as MeshInstance3D
		if mesh_instance == null or mesh_instance.mesh == null:
			continue
		var labels: Array[String] = [String(mesh_instance.name).to_lower()]
		var ancestor := mesh_instance.get_parent()
		while ancestor != null and ancestor != map_root:
			labels.append(String(ancestor.name).to_lower())
			ancestor = ancestor.get_parent()
		var label := ""
		for part in labels:
			label += part + " "
		if "kiko" in label or "spawn" in label or "guide" in label or "mannequin" in label:
			continue
		var walkable := _matches(label, WALKABLE_PATTERN)
		var explicit_collision := _matches(label, COLLISION_PATTERN)
		var wall_like := _matches(label, WALL_PATTERN)
		if not walkable and not (explicit_collision and wall_like):
			continue
		if walkable and _matches(label, "background|sky|himmel"):
			continue

		var shape := mesh_instance.mesh.create_trimesh_shape()
		if shape == null:
			continue
		var body := StaticBody3D.new()
		body.name = "AutoCollision_" + String(mesh_instance.name).replace(" ", "_")
		body.collision_layer = 1
		body.collision_mask = 0
		map_root.add_child(body)
		body.transform = map_root.global_transform.affine_inverse() * mesh_instance.global_transform
		var shape_node := CollisionShape3D.new()
		shape_node.shape = shape
		body.add_child(shape_node)
		built += 1
	return built

func _matches(value: String, pattern: String) -> bool:
	for token in pattern.split("|"):
		if value.contains(token):
			return true
	return false

func _add_fallback_ground(parent: Node3D, spawn: Vector3) -> void:
	var floor_body := StaticBody3D.new()
	floor_body.name = "FallbackGround"
	floor_body.position = spawn + Vector3(0.0, -0.12, 0.0)
	var floor_shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(300.0, 0.24, 300.0)
	floor_shape.shape = box
	floor_body.add_child(floor_shape)
	parent.add_child(floor_body)
	push_warning("No named walkable/collision meshes were found. Added a temporary test floor.")

func _spawn_enemy(position: Vector3) -> void:
	_enemy = CharacterBody3D.new()
	_enemy.set_script(ENEMY_SCRIPT)
	_runtime.add_child(_enemy)
	_enemy.global_position = position
	_enemy.target = _player
	var packed := load(DROWNED_MODEL) as PackedScene
	if packed != null:
		var model := packed.instantiate() as Node3D
		if model != null:
			_enemy.setup_visual(model)

func _clear_gameplay() -> void:
	get_tree().paused = false
	_paused = false
	_player = null
	_enemy = null
	if _runtime != null and is_instance_valid(_runtime):
		_runtime.queue_free()
	_runtime = null

func _build_hud() -> void:
	_clear_ui()
	var top := PanelContainer.new()
	top.position = Vector2(14.0, 14.0)
	top.custom_minimum_size = Vector2(240.0, 68.0)
	_ui_root.add_child(top)
	var health_stack := VBoxContainer.new()
	top.add_child(health_stack)
	_health_label = Label.new()
	_health_label.text = "KIKO · GESUNDHEIT 100%"
	health_stack.add_child(_health_label)
	_health_bar = ProgressBar.new()
	_health_bar.min_value = 0.0
	_health_bar.max_value = 100.0
	_health_bar.value = 100.0
	_health_bar.custom_minimum_size = Vector2(205.0, 16.0)
	_health_bar.show_percentage = false
	health_stack.add_child(_health_bar)

	var right := VBoxContainer.new()
	right.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	right.position = Vector2(-188.0, 14.0)
	right.custom_minimum_size = Vector2(174.0, 120.0)
	_ui_root.add_child(right)
	_make_hud_button(right, "INVENTAR  [I]", _toggle_inventory)
	_make_hud_button(right, "KARTE  [M]", _show_map_note)
	_make_hud_button(right, "PAUSE  [ESC]", _toggle_pause)

	var hint := Label.new()
	hint.text = "WASD / STICK  BEWEGEN    SHIFT  LAUFEN\nF  TASCHENLAMPE    Q  MEDIKIT    I  INVENTAR"
	hint.position = Vector2(14.0, -58.0)
	hint.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	hint.add_theme_font_size_override("font_size", 10)
	hint.add_theme_color_override("font_color", Color(0.78, 0.79, 0.81, 0.88))
	_ui_root.add_child(hint)

func _make_hud_button(parent: VBoxContainer, caption: String, callback: Callable) -> void:
	var button := Button.new()
	button.text = caption
	button.custom_minimum_size = Vector2(166.0, 30.0)
	button.add_theme_font_size_override("font_size", 11)
	button.pressed.connect(callback)
	parent.add_child(button)

func _on_health_changed(value: float) -> void:
	if _health_bar != null and is_instance_valid(_health_bar):
		_health_bar.value = value
	if _health_label != null and is_instance_valid(_health_label):
		_health_label.text = "KIKO · GESUNDHEIT %d%%" % roundi(value)

func _on_inventory_changed(count: int) -> void:
	if _inventory_open:
		_show_inventory()
	if count == 0:
		_play_sfx("res://assets/audio/sfx/wrong.wav", -10.0)

func _toggle_inventory() -> void:
	if _player == null or _paused:
		return
	_inventory_open = not _inventory_open
	if _inventory_open:
		_player.set_mouse_capture(false)
		_show_inventory()
	else:
		_build_hud()
		_player.set_mouse_capture(true)

func _show_inventory() -> void:
	_clear_ui()
	_add_backdrop(0.84)
	var stack := _make_panel()
	_make_title(stack, "INVENTAR", "KIKO · AUSRÜSTUNG")
	_inventory_label = Label.new()
	_inventory_label.text = "MEDIKITS: %d" % _player.medkits
	_inventory_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	stack.add_child(_inventory_label)
	_make_button(stack, "MEDIKIT BENUTZEN  [Q]", Callable(self, "_use_inventory_medkit"))
	_make_button(stack, "SCHLIESSEN  [I]", Callable(self, "_close_inventory"))

func _use_inventory_medkit() -> void:
	if _player != null:
		_player.use_medkit()
		_show_inventory()

func _close_inventory() -> void:
	_inventory_open = false
	_build_hud()
	if _player != null:
		_player.set_mouse_capture(true)

func _close_map_note() -> void:
	_build_hud()
	if _player != null:
		_player.set_mouse_capture(true)

func _show_map_note() -> void:
	if _player == null:
		return
	_player.set_mouse_capture(false)
	_clear_ui()
	_add_backdrop(0.83)
	var stack := _make_panel()
	_make_title(stack, "KARTE", "KARTENANSICHT NOCH IN PORTIERUNG")
	var message := Label.new()
	message.text = "Die native Welt ist geladen.\nDie interaktive Kartenoberfläche wird in einem\nspäteren Port-Schritt ergänzt."
	message.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	stack.add_child(message)
	_make_button(stack, "ZURÜCK", Callable(self, "_close_map_note"))

func _toggle_pause() -> void:
	if _player == null or _loading:
		return
	_paused = not _paused
	if _paused:
		_player.set_mouse_capture(false)
		get_tree().paused = true
		_clear_ui()
		_add_backdrop(0.78)
		var stack := _make_panel()
		_make_title(stack, "PAUSE", "SECRET TALES · GODOT")
		_make_button(stack, "WEITERSPIELEN", _resume_game)
		_make_button(stack, "NEU STARTEN", _restart_game)
		_make_button(stack, "HAUPTMENÜ", _return_to_menu)
	else:
		_resume_game()

func _resume_game() -> void:
	get_tree().paused = false
	_paused = false
	_build_hud()
	if _player != null:
		_player.set_mouse_capture(true)

func _restart_game() -> void:
	get_tree().paused = false
	_paused = false
	_inventory_open = false
	_load_game()

func _on_player_died() -> void:
	if _player != null:
		_player.play_death_sequence()
	await get_tree().create_timer(3.8).timeout
	if _player == null:
		return
	_show_game_over()

func _show_game_over() -> void:
	_paused = false
	get_tree().paused = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	_clear_ui()
	var red := ColorRect.new()
	red.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	red.color = Color(0.18, 0.015, 0.025, 0.88)
	_ui_root.add_child(red)
	var stack := _make_panel()
	_make_title(stack, "DU BIST GESTORBEN", "DIE DUNKELHEIT HAT DICH GEFUNDEN")
	_make_button(stack, "NEU STARTEN", _restart_game)
	_make_button(stack, "HAUPTMENÜ", _return_to_menu)

func _return_to_menu() -> void:
	_clear_gameplay()
	_inventory_open = false
	_show_main_menu()

func _show_load_error(message: String) -> void:
	_clear_ui()
	_add_backdrop(0.84)
	var stack := _make_panel()
	_make_title(stack, "LADEN FEHLGESCHLAGEN", "BITTE FEHLER MELDEN")
	var details := Label.new()
	details.text = message
	details.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	details.custom_minimum_size = Vector2(350.0, 80.0)
	stack.add_child(details)
	_make_button(stack, "ZURÜCK ZUR KAPITELWAHL", _show_chapter_menu)
	_make_button(stack, "HAUPTMENÜ", _show_main_menu)

func _play_sfx(path: String, volume_db: float = -8.0) -> void:
	if not ResourceLoader.exists(path):
		return
	if _sfx_player != null and is_instance_valid(_sfx_player):
		_sfx_player.stop()
		_sfx_player.queue_free()
	_sfx_player = AudioStreamPlayer.new()
	_sfx_player.stream = load(path) as AudioStream
	_sfx_player.volume_db = volume_db
	add_child(_sfx_player)
	_sfx_player.play()

func _quit_game() -> void:
	get_tree().quit()
