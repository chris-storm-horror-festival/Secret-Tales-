extends CharacterBody3D

signal health_changed(value: float)
signal died
signal pause_requested
signal inventory_changed(medkits: int)

const WALK_SPEED := 3.25
const RUN_SPEED := 5.15
const CROUCH_SPEED := 1.65
const MOUSE_SENSITIVITY := 0.0026
const MAX_HEALTH := 100.0

var health := MAX_HEALTH
var medkits := 1
var damage_multiplier := 1.0
var controls_enabled := true
var flashlight_on := true
var _gravity: float = ProjectSettings.get_setting("physics/3d/default_gravity")
var _visual_root: Node3D
var _camera_pivot: Node3D
var _spring_arm: SpringArm3D
var _camera: Camera3D
var _flashlight: SpotLight3D
var _animation_player: AnimationPlayer
var _animation_names: Dictionary = {}
var _death_started := false

func _ready() -> void:
	name = "KikoPlayer"
	collision_layer = 1
	collision_mask = 3
	floor_snap_length = 0.35
	floor_max_angle = deg_to_rad(48.0)

	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.37
	capsule.height = 1.9
	var collision := CollisionShape3D.new()
	collision.name = "PlayerCollision"
	collision.shape = capsule
	collision.position.y = 0.95
	add_child(collision)

	_visual_root = Node3D.new()
	_visual_root.name = "VisualRoot"
	add_child(_visual_root)

	_camera_pivot = Node3D.new()
	_camera_pivot.name = "CameraPivot"
	_camera_pivot.position = Vector3(0.0, 1.52, 0.0)
	add_child(_camera_pivot)

	_spring_arm = SpringArm3D.new()
	_spring_arm.name = "CameraSpringArm"
	_spring_arm.spring_length = 4.6
	_spring_arm.margin = 0.22
	_spring_arm.collision_mask = 1
	_camera_pivot.add_child(_spring_arm)

	_camera = Camera3D.new()
	_camera.name = "PlayerCamera"
	_camera.current = true
	_camera.fov = 58.0
	_spring_arm.add_child(_camera)

	_flashlight = SpotLight3D.new()
	_flashlight.name = "KikoFlashlight"
	_flashlight.light_color = Color(1.0, 0.91, 0.76)
	_flashlight.light_energy = 3.1
	_flashlight.spot_range = 18.0
	_flashlight.spot_angle = 38.0
	_flashlight.shadow_enabled = false
	_camera.add_child(_flashlight)

	health_changed.emit(health)
	inventory_changed.emit(medkits)

func configure(difficulty: String) -> void:
	match difficulty:
		"easy":
			damage_multiplier = 0.65
		"hard":
			damage_multiplier = 1.65
		_:
			damage_multiplier = 1.0

func setup_visual(model: Node3D) -> void:
	for child in _visual_root.get_children():
		child.queue_free()
	_visual_root.add_child(model)
	model.position = Vector3.ZERO
	_animation_player = model.find_child("AnimationPlayer", true, false) as AnimationPlayer
	if _animation_player == null:
		var players := model.find_children("*", "AnimationPlayer", true, false)
		if not players.is_empty():
			_animation_player = players[0] as AnimationPlayer
	_cache_animations()
	_play_animation("idle")

func _cache_animations() -> void:
	_animation_names.clear()
	if _animation_player == null:
		return
	for animation_name in _animation_player.get_animation_list():
		var lower := String(animation_name).to_lower()
		if "idle" in lower:
			_animation_names["idle"] = animation_name
		elif "running" in lower or lower == "run":
			_animation_names["run"] = animation_name
		elif "walking" in lower or lower == "walk":
			_animation_names["walk"] = animation_name
		elif "dying" in lower or lower == "die":
			_animation_names["die"] = animation_name
		elif "crouched" in lower:
			_animation_names["crouch"] = animation_name
		elif "injured" in lower or "hurt" in lower:
			_animation_names["hurt"] = animation_name

func _play_animation(key: String) -> void:
	if _animation_player == null or not _animation_names.has(key):
		return
	var clip: StringName = _animation_names[key]
	if _animation_player.current_animation != clip:
		_animation_player.play(clip, 0.18)

func _process(_delta: float) -> void:
	if not controls_enabled:
		return
	if Input.is_action_just_pressed("flashlight"):
		flashlight_on = not flashlight_on
		_flashlight.visible = flashlight_on
	if Input.is_action_just_pressed("use_medkit"):
		use_medkit()
	if Input.is_action_just_pressed("pause"):
		pause_requested.emit()

func _physics_process(delta: float) -> void:
	if not controls_enabled:
		if not is_on_floor():
			velocity.y -= _gravity * delta
			move_and_slide()
		return

	var input_vector := Input.get_vector("move_left", "move_right", "move_forward", "move_back")
	var running := Input.is_action_pressed("run")
	var sneaking := Input.is_action_pressed("sneak")
	var speed := WALK_SPEED
	if running:
		speed = RUN_SPEED
	elif sneaking:
		speed = CROUCH_SPEED

	var direction := _camera_pivot.global_transform.basis * Vector3(input_vector.x, 0.0, input_vector.y)
	direction.y = 0.0
	if direction.length_squared() > 0.001:
		direction = direction.normalized()
		_visual_root.look_at(_visual_root.global_position + direction, Vector3.UP)
		_play_animation("run" if running else ("crouch" if sneaking else "walk"))
	else:
		_play_animation("idle")

	velocity.x = direction.x * speed
	velocity.z = direction.z * speed
	if not is_on_floor():
		velocity.y -= _gravity * delta
	elif velocity.y < 0.0:
		velocity.y = -0.5
	move_and_slide()

func _unhandled_input(event: InputEvent) -> void:
	if not controls_enabled or Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
		return
	if event is InputEventMouseMotion:
		_camera_pivot.rotation.y -= event.relative.x * MOUSE_SENSITIVITY
		_camera_pivot.rotation.x = clamp(
			_camera_pivot.rotation.x - event.relative.y * MOUSE_SENSITIVITY,
			deg_to_rad(-58.0),
			deg_to_rad(32.0)
		)

func set_mouse_capture(enabled: bool) -> void:
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED if enabled else Input.MOUSE_MODE_VISIBLE

func take_damage(amount: float) -> void:
	if _death_started or not controls_enabled:
		return
	health = maxf(0.0, health - amount * damage_multiplier)
	health_changed.emit(health)
	if health <= 0.0:
		_death_started = true
		controls_enabled = false
		died.emit()

func use_medkit() -> void:
	if medkits <= 0 or health >= MAX_HEALTH or _death_started:
		return
	medkits -= 1
	health = minf(MAX_HEALTH, health + 35.0)
	health_changed.emit(health)
	inventory_changed.emit(medkits)

func play_death_sequence() -> void:
	controls_enabled = false
	_play_animation("die")
	if _camera_pivot == null:
		return
	var tween := create_tween()
	tween.set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	tween.tween_property(_camera_pivot, "rotation", Vector3(deg_to_rad(-8.0), _camera_pivot.rotation.y + deg_to_rad(24.0), 0.0), 1.15)
	tween.parallel().tween_property(_spring_arm, "spring_length", 2.6, 1.15)
	tween.tween_property(_camera_pivot, "rotation", Vector3(deg_to_rad(12.0), _camera_pivot.rotation.y + deg_to_rad(68.0), 0.0), 1.2)
	tween.parallel().tween_property(_spring_arm, "spring_length", 3.7, 1.2)
	tween.tween_property(_camera_pivot, "rotation", Vector3(deg_to_rad(-22.0), _camera_pivot.rotation.y + deg_to_rad(110.0), 0.0), 1.35)
	tween.parallel().tween_property(_spring_arm, "spring_length", 2.2, 1.35)

func get_camera() -> Camera3D:
	return _camera
