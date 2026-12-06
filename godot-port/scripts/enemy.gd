extends CharacterBody3D

enum BrainState { STALK, INVESTIGATE, HUNT, SEARCH }

@export var sight_range := 14.0
@export var walk_speed := 1.25
@export var hunt_speed := 2.35
@export var attack_range := 1.55
@export var attack_damage := 12.0

var target: CharacterBody3D
var damage_multiplier := 1.0
var state: BrainState = BrainState.STALK
var _gravity: float = ProjectSettings.get_setting("physics/3d/default_gravity")
var _attack_cooldown := 0.0
var _memory_left := 0.0
var _visual_root: Node3D

func _ready() -> void:
	name = "DrownedEnemy"
	collision_layer = 2
	collision_mask = 1
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.42
	capsule.height = 1.65
	var collision := CollisionShape3D.new()
	collision.shape = capsule
	collision.position.y = 0.82
	add_child(collision)
	_visual_root = Node3D.new()
	_visual_root.name = "VisualRoot"
	add_child(_visual_root)

func setup_visual(model: Node3D) -> void:
	_visual_root.add_child(model)
	model.position = Vector3.ZERO

func _physics_process(delta: float) -> void:
	if not is_instance_valid(target):
		return

	_attack_cooldown = maxf(0.0, _attack_cooldown - delta)
	_memory_left = maxf(0.0, _memory_left - delta)
	var to_player := target.global_position - global_position
	to_player.y = 0.0
	var distance := to_player.length()
	var direction := to_player.normalized() if distance > 0.01 else Vector3.ZERO

	if distance <= sight_range:
		state = BrainState.HUNT
		_memory_left = 6.5
	elif _memory_left > 0.0:
		state = BrainState.INVESTIGATE
	else:
		state = BrainState.STALK

	if state == BrainState.HUNT and distance <= attack_range:
		velocity.x = move_toward(velocity.x, 0.0, 8.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, 8.0 * delta)
		if _attack_cooldown <= 0.0:
			if target.has_method("take_damage"):
				target.take_damage(attack_damage * damage_multiplier)
			_attack_cooldown = 1.25
	elif direction.length_squared() > 0.001:
		var speed := hunt_speed if state == BrainState.HUNT else walk_speed
		velocity.x = direction.x * speed
		velocity.z = direction.z * speed
		_visual_root.look_at(_visual_root.global_position + direction, Vector3.UP)
	else:
		velocity.x = move_toward(velocity.x, 0.0, 3.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, 3.0 * delta)

	if not is_on_floor():
		velocity.y -= _gravity * delta
	else:
		velocity.y = -0.5
	move_and_slide()
