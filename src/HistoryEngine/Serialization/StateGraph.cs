using System.Collections;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using HistoryEngine.Core;

namespace HistoryEngine.Serialization;

/// <summary>
/// Writes and reads the simulation's own objects, exactly, field by field.
/// </summary>
/// <remarks>
/// <para><b>Not a file format anyone else should read.</b> The layout is whatever the engine's
/// classes happen to be, so it means something only to the build that wrote it.
/// <see cref="WorldStateFile"/> checks that before a byte of this is read. The export remains the
/// contract; this is a bookmark in a run.</para>
///
/// <para><b>Reflection rather than a hand-written method per entity</b>, because the failure that
/// matters is a field somebody adds and forgets to save: the history would resume, look right, and
/// quietly be a different one. Here a new field is saved by existing.</para>
///
/// <para><b>A shared object stays shared.</b> Both parties to a dispute hold the same record, so
/// identity is preserved rather than each side getting a copy that the other cannot see change.</para>
///
/// <para>Anything whose contents have no defined order, or no meaning outside the process —
/// hash tables, delegates, runtime types in general — is refused by name rather than guessed at.
/// Such a thing in the world's state is either a cache, which belongs in the list of what is
/// rebuilt, or a mistake.</para>
/// </remarks>
internal static class StateGraph
{
    private const BindingFlags Declared =
        BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly;

    private const byte Null = 0;
    private const byte Seen = 1;
    private const byte New = 2;

    private static bool IsList(Type type) =>
        type.IsGenericType && type.GetGenericTypeDefinition() == typeof(List<>);

    private static bool IsDetMap(Type type) =>
        type.IsGenericType && type.GetGenericTypeDefinition() == typeof(DetMap<,>);

    /// <summary>Every field of an object, its base classes' first, in declaration order.</summary>
    internal static FieldInfo[] FieldsOf(Type type)
    {
        var fields = new List<FieldInfo>();
        for (Type? at = type; at is not null && at != typeof(object) && at != typeof(ValueType); at = at.BaseType)
        {
            FieldInfo[] own = at.GetFields(Declared);
            Array.Sort(own, (a, b) => a.MetadataToken.CompareTo(b.MetadataToken));
            fields.InsertRange(0, own);
        }

        return fields.ToArray();
    }

    /// <summary>Whether an object of this type may be written field by field.</summary>
    /// <remarks>
    /// Also what stops a damaged or doctored file from naming a type of its own choosing.
    /// </remarks>
    private static void Require(Type type, string path)
    {
        bool ours = type.Assembly == typeof(StateGraph).Assembly
            && !typeof(Delegate).IsAssignableFrom(type)
            && !type.IsPointer;
        if (ours || IsList(type) || type.IsArray) return;

        // Value tuples and the like: plain fields, no identity, nothing hidden.
        if (type.IsValueType && type.FullName!.StartsWith("System.ValueTuple`", StringComparison.Ordinal)) return;

        throw new NotSupportedException(
            $"{path} is a {type}, which cannot be saved with a run. If it is a cache, add it to " +
            $"{nameof(WorldStateFile)}'s list of what is rebuilt; if it is state, hold it in a " +
            "list or a DetMap.");
    }

    internal sealed class Writer
    {
        private readonly BinaryWriter _out;
        private readonly Dictionary<object, int> _objects = new(ReferenceEqualityComparer.Instance);
        private readonly Dictionary<string, int> _strings = new(StringComparer.Ordinal);
        private readonly Dictionary<Type, int> _types = new();
        private readonly Dictionary<Type, FieldInfo[]> _fields = new();

        public Writer(Stream stream) => _out = new BinaryWriter(stream, Encoding.UTF8, leaveOpen: true);

        public void Flush() => _out.Flush();

        public void Write<T>(T value) => Value(typeof(T), value, typeof(T).Name);

        public void Fields(object owner, IEnumerable<FieldInfo> fields)
        {
            foreach (FieldInfo field in fields)
            {
                Value(field.FieldType, field.GetValue(owner), field.DeclaringType!.Name + "." + field.Name);
            }
        }

        private void Value(Type type, object? value, string path)
        {
            if (type == typeof(int)) Whole((int)value!);
            else if (type == typeof(EntityId))
            {
                var id = (EntityId)value!;
                _out.Write((byte)id.Kind);
                Whole(id.Index);
            }
            else if (type == typeof(double)) _out.Write((double)value!);
            else if (type == typeof(bool)) _out.Write((bool)value!);
            else if (type == typeof(string)) Text((string?)value);
            else if (type.IsEnum) Whole(Convert.ToInt64(value, null));
            else if (type == typeof(long)) Whole((long)value!);
            else if (type == typeof(ulong)) _out.Write((ulong)value!);
            else if (type == typeof(float)) _out.Write((float)value!);
            else if (type == typeof(uint)) _out.Write((uint)value!);
            else if (type == typeof(byte)) _out.Write((byte)value!);
            else if (type == typeof(JsonElement)) _out.Write(((JsonElement)value!).GetRawText());
            else if (Nullable.GetUnderlyingType(type) is Type inner)
            {
                _out.Write(value is not null);
                if (value is not null) Value(inner, value, path);
            }
            else if (type.IsValueType)
            {
                Require(type, path);
                Fields(value!, Cached(type));
            }
            else Object(value, path);
        }

        private void Object(object? value, string path)
        {
            if (value is null)
            {
                _out.Write(Null);
                return;
            }

            if (value is string text)
            {
                throw new NotSupportedException($"{path} holds the string '{text}' as an object.");
            }

            if (_objects.TryGetValue(value, out int seen))
            {
                _out.Write(Seen);
                _out.Write7BitEncodedInt(seen);
                return;
            }

            _objects.Add(value, _objects.Count);
            _out.Write(New);

            Type type = value.GetType();
            Require(type, path);
            TypeName(type);

            if (type.IsArray)
            {
                Items(type.GetElementType()!, (Array)value, path);
            }
            else if (IsList(type))
            {
                Items(type.GetGenericArguments()[0], (IList)value, path);
            }
            else if (IsDetMap(type))
            {
                // Everything but the comparer, which is always the type's own ordering.
                foreach (FieldInfo field in Cached(type))
                {
                    if (!IsList(field.FieldType)) continue;
                    Items(field.FieldType.GetGenericArguments()[0], (IList)field.GetValue(value)!, path);
                }
            }
            else Fields(value, Cached(type));
        }

        private void Items(Type element, IList items, string path)
        {
            _out.Write7BitEncodedInt(items.Count);
            if (items is byte[] bytes)
            {
                _out.Write(bytes);
                return;
            }

            for (int i = 0; i < items.Count; i++) Value(element, items[i], path);
        }

        /// <summary>Small either side of zero, which nearly every whole number in a history is.</summary>
        private void Whole(long value) => _out.Write7BitEncodedInt64((value << 1) ^ (value >> 63));

        private void Text(string? value)
        {
            if (value is null)
            {
                _out.Write7BitEncodedInt(0);
                return;
            }

            if (_strings.TryGetValue(value, out int seen))
            {
                _out.Write7BitEncodedInt(seen + 2);
                return;
            }

            _strings.Add(value, _strings.Count);
            _out.Write7BitEncodedInt(1);
            _out.Write(value);
        }

        private void TypeName(Type type)
        {
            if (_types.TryGetValue(type, out int seen))
            {
                _out.Write7BitEncodedInt(seen + 1);
                return;
            }

            _types.Add(type, _types.Count);
            _out.Write7BitEncodedInt(0);
            _out.Write(type.AssemblyQualifiedName!);
        }

        private FieldInfo[] Cached(Type type)
        {
            if (!_fields.TryGetValue(type, out FieldInfo[]? fields))
            {
                fields = FieldsOf(type);
                _fields.Add(type, fields);
            }

            return fields;
        }
    }

    internal sealed class Reader
    {
        private readonly BinaryReader _in;
        private readonly List<object> _objects = new();
        private readonly List<string> _strings = new();
        private readonly List<Type> _types = new();
        private readonly Dictionary<Type, FieldInfo[]> _fields = new();

        public Reader(Stream stream) => _in = new BinaryReader(stream, Encoding.UTF8, leaveOpen: true);

        public T Read<T>() => (T)Value(typeof(T), typeof(T).Name)!;

        public void Fields(object owner, IEnumerable<FieldInfo> fields)
        {
            foreach (FieldInfo field in fields)
            {
                field.SetValue(
                    owner, Value(field.FieldType, field.DeclaringType!.Name + "." + field.Name));
            }
        }

        private object? Value(Type type, string path)
        {
            if (type == typeof(int)) return checked((int)Whole());
            if (type == typeof(EntityId))
            {
                var kind = (EntityKind)_in.ReadByte();
                return new EntityId(kind, checked((int)Whole()));
            }

            if (type == typeof(double)) return _in.ReadDouble();
            if (type == typeof(bool)) return _in.ReadBoolean();
            if (type == typeof(string)) return Text();
            if (type.IsEnum) return Enum.ToObject(type, Whole());
            if (type == typeof(long)) return Whole();
            if (type == typeof(ulong)) return _in.ReadUInt64();
            if (type == typeof(float)) return _in.ReadSingle();
            if (type == typeof(uint)) return _in.ReadUInt32();
            if (type == typeof(byte)) return _in.ReadByte();
            if (type == typeof(JsonElement)) return JsonSerializer.Deserialize<JsonElement>(_in.ReadString());
            if (Nullable.GetUnderlyingType(type) is Type inner)
            {
                return _in.ReadBoolean() ? Value(inner, path) : null;
            }

            if (!type.IsValueType) return Object(path);

            Require(type, path);
            object value = RuntimeHelpers.GetUninitializedObject(type);
            Fields(value, Cached(type));
            return value;
        }

        private object? Object(string path)
        {
            byte tag = _in.ReadByte();
            if (tag == Null) return null;
            if (tag == Seen) return _objects[_in.Read7BitEncodedInt()];
            if (tag != New) throw new InvalidDataException($"{path} is damaged.");

            Type type = TypeName(path);

            if (type.IsArray)
            {
                Type element = type.GetElementType()!;
                int length = _in.Read7BitEncodedInt();
                if (element == typeof(byte))
                {
                    byte[] bytes = _in.ReadBytes(length);
                    if (bytes.Length != length) throw new EndOfStreamException();
                    _objects.Add(bytes);
                    return bytes;
                }

                Array array = Array.CreateInstance(element, length);
                _objects.Add(array);
                for (int i = 0; i < length; i++) array.SetValue(Value(element, path), i);
                return array;
            }

            if (IsList(type) || IsDetMap(type))
            {
                object made = Activator.CreateInstance(type)!;
                _objects.Add(made);
                if (IsList(type))
                {
                    Items(type.GetGenericArguments()[0], (IList)made, path);
                    return made;
                }

                foreach (FieldInfo field in Cached(type))
                {
                    if (!IsList(field.FieldType)) continue;
                    Items(field.FieldType.GetGenericArguments()[0], (IList)field.GetValue(made)!, path);
                }

                return made;
            }

            // No constructor runs. Constructors here derive starting values, and everything they
            // would derive is about to be overwritten by what it had become.
            object value = RuntimeHelpers.GetUninitializedObject(type);
            _objects.Add(value);
            Fields(value, Cached(type));
            return value;
        }

        private void Items(Type element, IList into, string path)
        {
            int count = _in.Read7BitEncodedInt();
            for (int i = 0; i < count; i++) into.Add(Value(element, path));
        }

        private long Whole()
        {
            long packed = _in.Read7BitEncodedInt64();
            return (long)((ulong)packed >> 1) ^ -(packed & 1);
        }

        private string? Text()
        {
            int at = _in.Read7BitEncodedInt();
            if (at == 0) return null;
            if (at > 1) return _strings[at - 2];

            string text = _in.ReadString();
            _strings.Add(text);
            return text;
        }

        private Type TypeName(string path)
        {
            int at = _in.Read7BitEncodedInt();
            if (at > 0) return _types[at - 1];

            string name = _in.ReadString();
            Type type = Type.GetType(name, throwOnError: false)
                ?? throw new InvalidDataException($"{path} names '{name}', which this engine does not have.");
            Require(type, path);
            _types.Add(type);
            return type;
        }

        private FieldInfo[] Cached(Type type)
        {
            if (!_fields.TryGetValue(type, out FieldInfo[]? fields))
            {
                fields = FieldsOf(type);
                _fields.Add(type, fields);
            }

            return fields;
        }
    }
}
