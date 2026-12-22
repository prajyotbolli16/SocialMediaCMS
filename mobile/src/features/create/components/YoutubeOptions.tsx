import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";

import { dashboardTheme as palette } from "../../../constants/dashboardTheme";

const categories = [
  ["1", "Film"],
  ["10", "Music"],
  ["17", "Sports"],
  ["20", "Gaming"],
  ["22", "People & blogs"],
  ["23", "Comedy"],
  ["24", "Entertainment"],
  ["26", "How-to"],
  ["27", "Education"],
  ["28", "Science & tech"],
] as const;
const visibilities = ["public", "unlisted", "private"] as const;

type Props = {
  title: string;
  description: string;
  tags: string[];
  categoryId: string;
  visibility: (typeof visibilities)[number];
  madeForKids: boolean;
  disabled?: boolean;
  onTitleChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onTagsChange: (value: string[]) => void;
  onCategoryChange: (value: string) => void;
  onVisibilityChange: (value: (typeof visibilities)[number]) => void;
  onMadeForKidsChange: (value: boolean) => void;
};

export function YoutubeOptions({
  title,
  description,
  tags,
  categoryId,
  visibility,
  madeForKids,
  disabled,
  onTitleChange,
  onDescriptionChange,
  onTagsChange,
  onCategoryChange,
  onVisibilityChange,
  onMadeForKidsChange,
}: Props) {
  const [tagInput, setTagInput] = useState("");

  const addTags = () => {
    const additions = tagInput
      .split(",")
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0 && tag.length <= 30);
    onTagsChange(Array.from(new Set([...tags, ...additions])).slice(0, 500));
    setTagInput("");
  };

  return (
    <View style={styles.section}>
      <View>
        <Text style={styles.title}>YouTube video details</Text>
        <Text style={styles.subtitle}>Add publishing details for the selected channel</Text>
      </View>
      <Text style={styles.label}>Video title</Text>
      <TextInput
        accessibilityLabel="YouTube video title"
        editable={!disabled}
        maxLength={100}
        onChangeText={onTitleChange}
        placeholder="Enter a video title"
        placeholderTextColor={palette.muted}
        value={title}
        style={styles.input}
      />
      <Text style={styles.label}>Description</Text>
      <TextInput
        accessibilityLabel="YouTube video description"
        editable={!disabled}
        maxLength={5000}
        multiline
        onChangeText={onDescriptionChange}
        placeholder="Describe your video (uses the post caption when left blank)"
        placeholderTextColor={palette.muted}
        textAlignVertical="top"
        value={description}
        style={[styles.input, styles.description]}
      />
      <Text style={styles.label}>Tags (comma separated)</Text>
      <View style={styles.tagEntry}>
        <TextInput
          accessibilityLabel="YouTube video tags"
          editable={!disabled}
          onChangeText={setTagInput}
          onSubmitEditing={addTags}
          placeholder="Add tags"
          placeholderTextColor={palette.muted}
          returnKeyType="done"
          value={tagInput}
          style={[styles.input, styles.tagInput]}
        />
        <Pressable
          accessibilityRole="button"
          disabled={disabled || !tagInput.trim()}
          onPress={addTags}
          style={styles.addButton}
        >
          <Text style={styles.addButtonText}>Add</Text>
        </Pressable>
      </View>
      {tags.length ? (
        <View style={styles.tags}>
          {tags.map((tag) => (
            <Pressable
              key={tag}
              accessibilityRole="button"
              accessibilityLabel={`Remove tag ${tag}`}
              disabled={disabled}
              onPress={() => onTagsChange(tags.filter((item) => item !== tag))}
              style={styles.tag}
            >
              <Text style={styles.tagText}>{tag} x</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Text style={styles.label}>Category</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {categories.map(([id, name]) => (
          <Pressable
            key={id}
            accessibilityRole="radio"
            accessibilityState={{ selected: categoryId === id }}
            disabled={disabled}
            onPress={() => onCategoryChange(id)}
            style={[styles.chip, categoryId === id && styles.chipSelected]}
          >
            <Text style={[styles.chipText, categoryId === id && styles.chipTextSelected]}>{name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Text style={styles.label}>Visibility</Text>
      <View style={styles.chips}>
        {visibilities.map((item) => (
          <Pressable
            key={item}
            accessibilityRole="radio"
            accessibilityState={{ selected: visibility === item }}
            disabled={disabled}
            onPress={() => onVisibilityChange(item)}
            style={[styles.chip, visibility === item && styles.chipSelected]}
          >
            <Text style={[styles.chipText, visibility === item && styles.chipTextSelected]}>
              {item[0].toUpperCase() + item.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.audience}>
        <View style={styles.audienceCopy}>
          <Text style={styles.label}>Made for kids</Text>
          <Text style={styles.subtitle}>Declare whether this video is directed to children.</Text>
        </View>
        <Switch
          accessibilityLabel="Made for kids"
          disabled={disabled}
          onValueChange={onMadeForKidsChange}
          value={madeForKids}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 9, padding: 14, borderRadius: 18, backgroundColor: palette.surface },
  title: { color: palette.text, fontSize: 15, fontWeight: "700" },
  subtitle: { marginTop: 3, color: palette.secondaryText, fontSize: 10, lineHeight: 15 },
  label: { color: palette.text, fontSize: 11, fontWeight: "700" },
  input: {
    minHeight: 42,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    backgroundColor: palette.background,
    color: palette.text,
    fontSize: 12,
  },
  description: { minHeight: 90, paddingTop: 10 },
  tagEntry: { flexDirection: "row", alignItems: "center", gap: 7 },
  tagInput: { flex: 1 },
  addButton: {
    minHeight: 40,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: palette.charcoal,
  },
  addButtonText: { color: palette.surface, fontSize: 11, fontWeight: "700" },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, backgroundColor: palette.soft },
  tagText: { color: palette.text, fontSize: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: {
    minHeight: 31,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: palette.background,
  },
  chipSelected: { backgroundColor: palette.charcoal },
  chipText: { color: palette.secondaryText, fontSize: 10 },
  chipTextSelected: { color: palette.surface, fontWeight: "700" },
  audience: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 3 },
  audienceCopy: { flex: 1 },
});
